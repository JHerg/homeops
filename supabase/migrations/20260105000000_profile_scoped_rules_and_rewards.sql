-- ============================================================================
-- HomeOps Migration: Kindspezifische Eskalationsstufen & Prämien
-- (profile_id NULL = gilt für alle Kinder; sonst spezifisch für ein Kind)
-- Idempotent ausführbar – bestehende Einträge bleiben NULL (Alle Kinder)
-- ============================================================================

-- 1. Optionales profile_id auf escalation_rules
alter table public.escalation_rules
  add column if not exists profile_id uuid references public.profiles(id) on delete cascade;

create index if not exists idx_escalation_rules_profile_active
  on public.escalation_rules(profile_id, is_active, threshold_points);

-- 2. Optionales profile_id auf reward_milestones
alter table public.reward_milestones
  add column if not exists profile_id uuid references public.profiles(id) on delete cascade;

create index if not exists idx_reward_milestones_profile_active
  on public.reward_milestones(profile_id, is_active, points_required);

-- 3. RPC request_reward_redemption aktualisieren: prüft zusätzlich,
--    dass die Prämie für alle Kinder (profile_id IS NULL) oder genau für dieses Kind gilt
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

  if v_milestone.profile_id is not null and v_milestone.profile_id <> p_profile_id then
    raise exception 'Diese Prämie gilt nur für ein anderes Familienmitglied';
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
