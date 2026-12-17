-- ============================================================================
-- HomeOps Migration: Prämien-Anfragen mit Eltern-Freigabe, Minuten-Prämien
-- (Sparpunkte -> Spielminuten) & atomarer Spielzeit-Timer-Abschluss
-- Idempotent ausführbar auf bestehenden HomeOps-Datenbanken
-- ============================================================================

-- 1. Minuten-Prämien auf reward_milestones ermöglichen (0 = Sach-/Wunsch-Prämie)
alter table public.reward_milestones
  add column if not exists reward_gaming_minutes integer not null default 0
  check (reward_gaming_minutes >= 0);

-- 2. Neue Tabelle: Prämien-Anfragen durch Kinder (Freigabe durch Eltern)
create table if not exists public.reward_requests (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  milestone_id uuid references public.reward_milestones(id) on delete set null,
  reward_title text not null,
  points_cost integer not null check (points_cost > 0),
  reward_gaming_minutes integer not null default 0 check (reward_gaming_minutes >= 0),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  child_note text,
  parent_comment text,
  requested_at timestamptz not null default now(),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_reward_requests_status_requested
  on public.reward_requests(status, requested_at asc);

create index if not exists idx_reward_requests_profile_status
  on public.reward_requests(profile_id, status, requested_at desc);

drop trigger if exists trg_reward_requests_updated_at on public.reward_requests;
create trigger trg_reward_requests_updated_at before update on public.reward_requests
for each row execute function public.set_updated_at();

-- 3. Atomare RPC: Kind fragt Prämie an (mit Doppel-Verplanungs-Schutz!)
create or replace function public.request_reward_redemption(
  p_profile_id uuid,
  p_milestone_id uuid,
  p_child_note text default null
)
returns public.reward_requests
language plpgsql
security definer
as $$
declare
  v_profile public.profiles;
  v_milestone public.reward_milestones;
  v_reserved integer := 0;
  v_available integer := 0;
  v_req public.reward_requests;
begin
  -- Profilzeile sperren, damit parallele Klicks/Geräte keine Punkte doppelt verplanen
  select * into v_profile
  from public.profiles
  where id = p_profile_id
  for update;

  if not found then
    raise exception 'Profil % nicht gefunden', p_profile_id;
  end if;

  select * into v_milestone
  from public.reward_milestones
  where id = p_milestone_id and is_active = true;

  if not found then
    raise exception 'Prämie % nicht gefunden oder inaktiv', p_milestone_id;
  end if;

  select coalesce(sum(points_cost), 0)::integer into v_reserved
  from public.reward_requests
  where profile_id = p_profile_id
    and status = 'pending';

  v_available := v_profile.savings_points_balance - v_reserved;

  if v_available < v_milestone.points_required then
    raise exception 'Nicht genügend freie Sparpunkte (verfügbar: % Pkt., bereits reserviert: % Pkt., benötigt: % Pkt.)',
      v_available, v_reserved, v_milestone.points_required;
  end if;

  insert into public.reward_requests (
    profile_id,
    milestone_id,
    reward_title,
    points_cost,
    reward_gaming_minutes,
    status,
    child_note
  ) values (
    p_profile_id,
    v_milestone.id,
    v_milestone.title,
    v_milestone.points_required,
    coalesce(v_milestone.reward_gaming_minutes, 0),
    'pending',
    nullif(trim(coalesce(p_child_note, '')), '')
  )
  returning * into v_req;

  return v_req;
end;
$$;

-- 4. Atomare RPC: Eltern geben Prämien-Anfrage frei oder lehnen sie ab
create or replace function public.review_reward_request(
  p_request_id uuid,
  p_decision text,
  p_comment text default null
)
returns public.reward_requests
language plpgsql
security definer
as $$
declare
  v_req public.reward_requests;
  v_profile public.profiles;
  v_clean_comment text := nullif(trim(coalesce(p_comment, '')), '');
  v_reason text;
begin
  if p_decision not in ('approve', 'reject') then
    raise exception 'Ungültige Entscheidung: % (erlaubt: approve, reject)', p_decision;
  end if;

  select * into v_req
  from public.reward_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Prämien-Anfrage % nicht gefunden', p_request_id;
  end if;

  if v_req.status <> 'pending' then
    raise exception 'Prämien-Anfrage wurde bereits bearbeitet (Status: %)', v_req.status;
  end if;

  if p_decision = 'approve' then
    select * into v_profile
    from public.profiles
    where id = v_req.profile_id
    for update;

    if not found then
      raise exception 'Profil % nicht gefunden', v_req.profile_id;
    end if;

    if v_profile.savings_points_balance < v_req.points_cost then
      raise exception 'Kontostand reicht nicht mehr aus (% Pkt. vorhanden, % Pkt. benötigt)',
        v_profile.savings_points_balance, v_req.points_cost;
    end if;

    update public.profiles
    set savings_points_balance = savings_points_balance - v_req.points_cost,
        gaming_minutes_balance = gaming_minutes_balance + v_req.reward_gaming_minutes
    where id = v_profile.id;

    v_reason := 'Prämie eingelöst: ' || v_req.reward_title;
    if v_req.reward_gaming_minutes > 0 then
      v_reason := v_reason || ' (+' || v_req.reward_gaming_minutes || ' Min. Spielzeit)';
    end if;

    insert into public.point_ledger (
      profile_id,
      entry_type,
      gaming_minutes_delta,
      savings_points_delta,
      reason,
      created_by
    ) values (
      v_profile.id,
      'milestone_redeem',
      v_req.reward_gaming_minutes,
      -v_req.points_cost,
      v_reason,
      'parent'
    );

    update public.reward_requests
    set status = 'approved',
        reviewed_at = now(),
        parent_comment = v_clean_comment
    where id = v_req.id
    returning * into v_req;
  else
    -- Ablehnung: Punkte bleiben unangetastet, Reservierung wird sofort frei
    update public.reward_requests
    set status = 'rejected',
        reviewed_at = now(),
        parent_comment = v_clean_comment
    where id = v_req.id
    returning * into v_req;
  end if;

  return v_req;
end;
$$;

-- 5. Atomare RPC: Offene Anfrage vor Eltern-Prüfung zurückziehen
create or replace function public.cancel_reward_request(p_request_id uuid)
returns public.reward_requests
language plpgsql
security definer
as $$
declare
  v_req public.reward_requests;
begin
  select * into v_req
  from public.reward_requests
  where id = p_request_id
  for update;

  if not found then
    raise exception 'Prämien-Anfrage % nicht gefunden', p_request_id;
  end if;

  if v_req.status <> 'pending' then
    raise exception 'Nur offene Anfragen können zurückgezogen werden';
  end if;

  update public.reward_requests
  set status = 'cancelled',
      reviewed_at = now()
  where id = v_req.id
  returning * into v_req;

  return v_req;
end;
$$;

-- 6. Atomare RPC: Spielzeit-Timer sauber beenden & Minuten in einem Schritt abbuchen
create or replace function public.finish_gaming_session(
  p_profile_id uuid,
  p_used_minutes integer default null
)
returns public.profiles
language plpgsql
security definer
as $$
declare
  v_profile public.profiles;
  v_elapsed_sec integer := 0;
  v_requested_min integer := 0;
  v_deduct integer := 0;
begin
  select * into v_profile
  from public.profiles
  where id = p_profile_id
  for update;

  if not found then
    raise exception 'Profil % nicht gefunden', p_profile_id;
  end if;

  v_elapsed_sec := greatest(0, coalesce(v_profile.active_gaming_paused_seconds, 0));
  if v_profile.active_gaming_started_at is not null then
    v_elapsed_sec := v_elapsed_sec + greatest(0, floor(extract(epoch from (now() - v_profile.active_gaming_started_at)))::integer);
  end if;

  if p_used_minutes is not null and p_used_minutes > 0 then
    v_requested_min := p_used_minutes;
  elsif v_elapsed_sec > 0 then
    v_requested_min := greatest(1, ceil(v_elapsed_sec::numeric / 60.0)::integer);
  else
    v_requested_min := 0;
  end if;

  v_deduct := least(greatest(0, v_profile.gaming_minutes_balance), greatest(0, v_requested_min));

  update public.profiles
  set gaming_minutes_balance = greatest(0, gaming_minutes_balance - v_deduct),
      active_gaming_started_at = null,
      active_gaming_paused_seconds = 0
  where id = v_profile.id
  returning * into v_profile;

  if v_deduct > 0 then
    insert into public.point_ledger (
      profile_id,
      entry_type,
      gaming_minutes_delta,
      savings_points_delta,
      reason,
      created_by
    ) values (
      v_profile.id,
      'gaming_spend',
      -v_deduct,
      0,
      'Spielzeit genutzt (' || v_deduct || ' Min.)',
      'child'
    );
  end if;

  return v_profile;
end;
$$;

-- 7. Row Level Security & Rechte
alter table public.reward_requests enable row level security;

drop policy if exists "homeops_all_reward_requests" on public.reward_requests;
create policy "homeops_all_reward_requests" on public.reward_requests
  for all to anon, authenticated using (true) with check (true);

grant execute on function public.request_reward_redemption(uuid, uuid, text) to anon, authenticated;
grant execute on function public.review_reward_request(uuid, text, text) to anon, authenticated;
grant execute on function public.cancel_reward_request(uuid) to anon, authenticated;
grant execute on function public.finish_gaming_session(uuid, integer) to anon, authenticated;

-- 8. Beispiel-Minuten-Prämien (idempotent)
insert into public.reward_milestones (id, title, description, points_required, reward_gaming_minutes, sort_order) values
  ('35555555-5555-4555-8555-555555555501', '+15 Spielminuten', '10 Sparpunkte gegen 15 Extra-Spielminuten eintauschen', 10, 15, 0),
  ('35555555-5555-4555-8555-555555555502', '+30 Spielminuten', '18 Sparpunkte gegen 30 Extra-Spielminuten eintauschen', 18, 30, 1)
on conflict (id) do nothing;
