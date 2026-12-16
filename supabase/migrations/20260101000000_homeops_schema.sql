-- ============================================================================
-- HomeOps – Reine Haushalts- & Motivations-App (Supabase Schema, RPCs & Seed)
-- Für alle Familienmitglieder: Helene (15), Jacob (12), Mama & Papa
-- Kompatibel mit moderner Web-App (@supabase/supabase-js) & iOS 12 kiosk.html
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Basis-Tabellen
-- ----------------------------------------------------------------------------

create table if not exists public.app_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  display_name text not null,
  role text not null default 'child' check (role in ('child', 'parent')),
  age integer check (age is null or (age >= 0 and age <= 120)),
  accent_color text not null default '#38bdf8',
  gaming_minutes_balance integer not null default 0,
  savings_points_balance integer not null default 0,
  current_streak integer not null default 0,
  best_streak integer not null default 0,
  active_gaming_started_at timestamptz,
  active_gaming_paused_seconds integer not null default 0,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  -- NULL = Offene Aufgabe in der Bonus-Börse (jedes Familienmitglied kann sie schnappen)
  profile_id uuid references public.profiles(id) on delete cascade,
  title text not null,
  description text,
  category text not null default 'Haushalt',
  approval_mode text not null default 'parent_approval'
    check (approval_mode in ('parent_approval', 'trust_auto')),
  -- ISO Wochentage: 1 = Montag .. 7 = Sonntag; leeres Array = flexibel/Bonus-Pool
  due_weekdays integer[] not null default '{}',
  reward_gaming_minutes integer not null default 0 check (reward_gaming_minutes >= 0),
  reward_savings_points integer not null default 0 check (reward_savings_points >= 0),
  penalty_points integer not null default 0 check (penalty_points >= 0),
  is_mandatory boolean not null default true,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.subtasks (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  title text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.task_runs (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  run_date date not null default current_date,
  status text not null default 'open'
    check (status in ('open', 'in_progress', 'pending_approval', 'approved', 'rejected', 'overdue_penalized')),
  completed_subtask_ids uuid[] not null default '{}',
  submitted_at timestamptz,
  reviewed_at timestamptz,
  parent_comment text,
  reward_granted boolean not null default false,
  penalty_applied boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint task_runs_task_date_unique unique (task_id, run_date)
);

create table if not exists public.reward_milestones (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  points_required integer not null check (points_required > 0),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.escalation_rules (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  affected_target text not null,
  threshold_points integer not null check (threshold_points < 0),
  blocks_gaming boolean not null default false,
  lock_template text not null,
  unlock_template text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.point_ledger (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  entry_type text not null
    check (entry_type in ('task_reward', 'penalty', 'gaming_spend', 'milestone_redeem', 'manual_adjustment')),
  gaming_minutes_delta integer not null default 0,
  savings_points_delta integer not null default 0,
  reason text not null,
  related_task_run_id uuid references public.task_runs(id) on delete set null,
  created_by text not null default 'system',
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2. Indizes & updated_at Trigger
-- ----------------------------------------------------------------------------

create index if not exists idx_tasks_profile_active on public.tasks(profile_id, is_active, sort_order);
create index if not exists idx_subtasks_task_order on public.subtasks(task_id, sort_order);
create index if not exists idx_task_runs_date_profile on public.task_runs(run_date, profile_id);
create index if not exists idx_task_runs_status on public.task_runs(status, run_date);
create index if not exists idx_point_ledger_profile_created on public.point_ledger(profile_id, created_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists trg_tasks_updated_at on public.tasks;
create trigger trg_tasks_updated_at before update on public.tasks
for each row execute function public.set_updated_at();

drop trigger if exists trg_task_runs_updated_at on public.task_runs;
create trigger trg_task_runs_updated_at before update on public.task_runs
for each row execute function public.set_updated_at();

drop trigger if exists trg_app_settings_updated_at on public.app_settings;
create trigger trg_app_settings_updated_at before update on public.app_settings
for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Atomare RPC-Funktionen (für Web-App & iOS-12-Kiosk)
-- ----------------------------------------------------------------------------

-- 3.1 Tagesaktuelle task_runs für alle heute fälligen zugewiesenen Aufgaben erzeugen
create or replace function public.ensure_daily_task_runs(p_run_date date default current_date)
returns integer
language plpgsql
security definer
as $$
declare
  v_dow integer := extract(isodow from p_run_date)::integer;
  v_inserted integer := 0;
begin
  insert into public.task_runs (task_id, profile_id, run_date, status)
  select t.id, t.profile_id, p_run_date, 'open'
  from public.tasks t
  where t.is_active = true
    and t.profile_id is not null
    and (
      v_dow = any(t.due_weekdays)
      or cardinality(t.due_weekdays) = 0
    )
  on conflict (task_id, run_date) do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted;
end;
$$;

-- 3.2 Freie Aufgabe aus der Bonus-Börse (profile_id is null) für heute schnappen
create or replace function public.claim_pool_task(
  p_task_id uuid,
  p_profile_id uuid,
  p_run_date date default current_date
)
returns public.task_runs
language plpgsql
security definer
as $$
declare
  v_task public.tasks;
  v_run public.task_runs;
begin
  select * into v_task from public.tasks where id = p_task_id and is_active = true;
  if not found then
    raise exception 'pool task % not found', p_task_id;
  end if;

  select * into v_run from public.task_runs where task_id = p_task_id and run_date = p_run_date;
  if found then
    return v_run;
  end if;

  insert into public.task_runs (task_id, profile_id, run_date, status)
  values (p_task_id, p_profile_id, p_run_date, 'open')
  returning * into v_run;

  return v_run;
end;
$$;

-- 3.3 Unterpunkt abhaken/abwählen & Aufgabe automatisch auswerten
create or replace function public.toggle_subtask_and_evaluate(
  p_task_run_id uuid,
  p_subtask_id uuid
)
returns public.task_runs
language plpgsql
security definer
as $$
declare
  v_run public.task_runs;
  v_task public.tasks;
  v_profile public.profiles;
  v_total_subtasks integer;
  v_completed uuid[];
  v_done_count integer;
  v_new_status text;
  v_should_credit boolean := false;
begin
  select * into v_run from public.task_runs where id = p_task_run_id for update;
  if not found then
    raise exception 'task_run % not found', p_task_run_id;
  end if;

  if v_run.status in ('approved', 'overdue_penalized') then
    return v_run;
  end if;

  select * into v_task from public.tasks where id = v_run.task_id;
  if not found then
    raise exception 'task % not found', v_run.task_id;
  end if;

  select * into v_profile from public.profiles where id = v_run.profile_id;

  if p_subtask_id = any(v_run.completed_subtask_ids) then
    v_completed := array_remove(v_run.completed_subtask_ids, p_subtask_id);
  else
    v_completed := array_append(v_run.completed_subtask_ids, p_subtask_id);
  end if;

  select count(*) into v_total_subtasks
  from public.subtasks
  where task_id = v_task.id;

  select count(*) into v_done_count
  from public.subtasks
  where task_id = v_task.id
    and id = any(v_completed);

  if v_total_subtasks > 0 and v_done_count >= v_total_subtasks then
    -- Eltern-Aufgaben oder trust_auto gehen direkt in approved
    if v_task.approval_mode = 'trust_auto' or v_profile.role = 'parent' then
      v_new_status := 'approved';
      if not v_run.reward_granted then
        v_should_credit := true;
      end if;
    else
      v_new_status := 'pending_approval';
    end if;
  elsif v_done_count > 0 then
    v_new_status := 'in_progress';
  else
    v_new_status := 'open';
  end if;

  update public.task_runs
  set completed_subtask_ids = v_completed,
      status = v_new_status,
      submitted_at = case when v_new_status in ('pending_approval', 'approved') then coalesce(submitted_at, now()) else null end,
      reviewed_at = case when v_new_status = 'approved' then now() else reviewed_at end,
      reward_granted = case when v_should_credit then true else reward_granted end
  where id = p_task_run_id
  returning * into v_run;

  if v_should_credit then
    update public.profiles
    set gaming_minutes_balance = gaming_minutes_balance + case when role = 'child' then v_task.reward_gaming_minutes else 0 end,
        savings_points_balance = savings_points_balance + v_task.reward_savings_points,
        current_streak = current_streak + 1,
        best_streak = greatest(best_streak, current_streak + 1)
    where id = v_run.profile_id;

    insert into public.point_ledger (
      profile_id, entry_type, gaming_minutes_delta, savings_points_delta,
      reason, related_task_run_id, created_by
    ) values (
      v_run.profile_id,
      'task_reward',
      case when v_profile.role = 'child' then v_task.reward_gaming_minutes else 0 end,
      v_task.reward_savings_points,
      'Direkt-Gutschrift: ' || v_task.title,
      v_run.id,
      'auto'
    );
  end if;

  return v_run;
end;
$$;

-- 3.4 Eltern-Abnahme (Freigeben oder Ablehnen mit Kommentar)
create or replace function public.review_task_run(
  p_task_run_id uuid,
  p_decision text,
  p_comment text default null
)
returns public.task_runs
language plpgsql
security definer
as $$
declare
  v_run public.task_runs;
  v_task public.tasks;
  v_should_credit boolean := false;
begin
  if p_decision not in ('approve', 'reject') then
    raise exception 'Invalid decision: %', p_decision;
  end if;

  select * into v_run from public.task_runs where id = p_task_run_id for update;
  if not found then
    raise exception 'task_run % not found', p_task_run_id;
  end if;

  select * into v_task from public.tasks where id = v_run.task_id;

  if p_decision = 'approve' then
    if not v_run.reward_granted then
      v_should_credit := true;
    end if;

    update public.task_runs
    set status = 'approved',
        reviewed_at = now(),
        parent_comment = p_comment,
        reward_granted = true
    where id = p_task_run_id
    returning * into v_run;

    if v_should_credit then
      update public.profiles
      set gaming_minutes_balance = gaming_minutes_balance + case when role = 'child' then v_task.reward_gaming_minutes else 0 end,
          savings_points_balance = savings_points_balance + v_task.reward_savings_points,
          current_streak = current_streak + 1,
          best_streak = greatest(best_streak, current_streak + 1)
      where id = v_run.profile_id;

      insert into public.point_ledger (
        profile_id, entry_type, gaming_minutes_delta, savings_points_delta,
        reason, related_task_run_id, created_by
      ) values (
        v_run.profile_id, 'task_reward', v_task.reward_gaming_minutes, v_task.reward_savings_points,
        'Freigegeben: ' || v_task.title, v_run.id, 'parent'
      );
    end if;
  else
    update public.task_runs
    set status = 'rejected',
        reviewed_at = now(),
        parent_comment = coalesce(nullif(trim(p_comment), ''), 'Bitte noch einmal prüfen.')
    where id = p_task_run_id
    returning * into v_run;
  end if;

  return v_run;
end;
$$;

-- 3.5 Überfällige Pflichtaufgaben prüfen und Minuspunkte abziehen
create or replace function public.apply_overdue_penalties(p_before_date date default current_date)
returns integer
language plpgsql
security definer
as $$
declare
  v_rec record;
  v_count integer := 0;
begin
  for v_rec in
    select tr.id as run_id, tr.profile_id, tr.run_date, t.title, t.penalty_points
    from public.task_runs tr
    join public.tasks t on t.id = tr.task_id
    where tr.run_date < p_before_date
      and tr.status in ('open', 'in_progress', 'rejected')
      and tr.penalty_applied = false
      and t.is_mandatory = true
      and t.penalty_points > 0
    for update of tr
  loop
    update public.task_runs
    set status = 'overdue_penalized',
        penalty_applied = true
    where id = v_rec.run_id;

    update public.profiles
    set savings_points_balance = savings_points_balance - v_rec.penalty_points,
        current_streak = 0
    where id = v_rec.profile_id;

    insert into public.point_ledger (
      profile_id, entry_type, gaming_minutes_delta, savings_points_delta,
      reason, related_task_run_id, created_by
    ) values (
      v_rec.profile_id, 'penalty', 0, -v_rec.penalty_points,
      'Überfällig (' || to_char(v_rec.run_date, 'DD.MM.') || '): ' || v_rec.title,
      v_rec.run_id, 'system'
    );

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- 3.6 Atomare Kontokorrektur / Spielzeit-Buchung / Prämien-Einlösung
create or replace function public.adjust_profile_balance(
  p_profile_id uuid,
  p_gaming_delta integer,
  p_savings_delta integer,
  p_reason text,
  p_entry_type text default 'manual_adjustment',
  p_created_by text default 'parent'
)
returns public.profiles
language plpgsql
security definer
as $$
declare
  v_profile public.profiles;
begin
  update public.profiles
  set gaming_minutes_balance = greatest(0, gaming_minutes_balance + p_gaming_delta),
      savings_points_balance = savings_points_balance + p_savings_delta
  where id = p_profile_id
  returning * into v_profile;

  if not found then
    raise exception 'profile % not found', p_profile_id;
  end if;

  insert into public.point_ledger (
    profile_id, entry_type, gaming_minutes_delta, savings_points_delta,
    reason, created_by
  ) values (
    p_profile_id, p_entry_type, p_gaming_delta, p_savings_delta,
    p_reason, p_created_by
  );

  return v_profile;
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Row Level Security
-- ----------------------------------------------------------------------------

alter table public.app_settings enable row level security;
alter table public.profiles enable row level security;
alter table public.tasks enable row level security;
alter table public.subtasks enable row level security;
alter table public.task_runs enable row level security;
alter table public.reward_milestones enable row level security;
alter table public.escalation_rules enable row level security;
alter table public.point_ledger enable row level security;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'app_settings', 'profiles', 'tasks', 'subtasks', 'task_runs',
    'reward_milestones', 'escalation_rules', 'point_ledger'
  ] loop
    execute format('drop policy if exists "homeops_all_%s" on public.%I', tbl, tbl);
    execute format('create policy "homeops_all_%s" on public.%I for all to anon, authenticated using (true) with check (true)', tbl, tbl);
  end loop;
end $$;

grant execute on function public.ensure_daily_task_runs(date) to anon, authenticated;
grant execute on function public.claim_pool_task(uuid, uuid, date) to anon, authenticated;
grant execute on function public.toggle_subtask_and_evaluate(uuid, uuid) to anon, authenticated;
grant execute on function public.review_task_run(uuid, text, text) to anon, authenticated;
grant execute on function public.apply_overdue_penalties(date) to anon, authenticated;
grant execute on function public.adjust_profile_balance(uuid, integer, integer, text, text, text) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. Initiale Seed-Daten (idempotent)
-- ----------------------------------------------------------------------------

insert into public.app_settings (key, value) values
  ('parent_pin', '1234'),
  ('household_name', 'HomeOps'),
  ('kiosk_poll_seconds', '120'),
  ('weekly_team_goal_points', '120'),
  ('weekly_team_goal_reward', 'Gemeinsamer Pizza- & Spieleabend am Wochenende'),
  ('household_note', 'Alle ziehen mit: Wer heute eine Aufgabe aus der Bonus-Börse schnappt, pusht auch das Familien-Wochenziel!')
on conflict (key) do nothing;

insert into public.profiles (id, slug, display_name, role, age, accent_color, gaming_minutes_balance, savings_points_balance, current_streak, best_streak, sort_order) values
  ('11111111-1111-4111-8111-111111111111', 'helene', 'Helene', 'child',  15,   '#38bdf8', 45, 28, 4, 9, 1),
  ('22222222-2222-4222-8222-222222222222', 'jacob',  'Jacob',  'child',  12,   '#34d399', 30, 14, 2, 6, 2),
  ('33333333-3333-4333-8333-333333333301', 'mama',   'Mama',   'parent', null, '#a78bfa', 0,  36, 5, 12, 3),
  ('33333333-3333-4333-8333-333333333302', 'papa',   'Papa',   'parent', null, '#f59e0b', 0,  32, 4, 10, 4)
on conflict (slug) do nothing;

-- Meilenstein-Leiter für Sparpunkte
insert into public.reward_milestones (id, title, description, points_required, sort_order) values
  ('31111111-1111-4111-8111-111111111111', 'Süßigkeiten nach Wahl', 'Freie Auswahl beim nächsten Einkauf oder Kiosk', 20, 1),
  ('32222222-2222-4222-8222-222222222222', 'Essen nach Wahl', 'Wunschgericht für die ganze Familie bestimmen', 35, 2),
  ('33333333-3333-4333-8333-333333333333', 'Familienfilm', 'Filmabend inkl. Wunschfilm & Snacks', 50, 3),
  ('34444444-4444-4444-8444-344444444444', 'Wunsch-Ausflug', 'Gemeinsamer Tagesausflug nach Wahl', 100, 4)
on conflict (id) do nothing;

-- Eskalationsstufen bei Minus-Konto (inkl. fertiger Textvorlagen)
insert into public.escalation_rules (id, label, affected_target, threshold_points, blocks_gaming, lock_template, unlock_template, sort_order) values
  (
    '41111111-1111-4111-8111-111111111111',
    'Stufe 1: WhatsApp gesperrt',
    'WhatsApp',
    -10,
    false,
    'Family Link / Gemini: Sperre WhatsApp für {name} ab sofort (Sparpunkte-Stand: {balance} Pkt., Stufe -10 erreicht).',
    'Family Link / Gemini: Entsperre WhatsApp für {name} wieder (Sparpunkte-Stand: {balance} Pkt., wieder im grünen Bereich).',
    1
  ),
  (
    '42222222-2222-4222-8222-222222222222',
    'Stufe 2: Snapchat gesperrt',
    'Snapchat',
    -20,
    false,
    'Family Link / Gemini: Sperre Snapchat für {name} ab sofort (Sparpunkte-Stand: {balance} Pkt., Stufe -20 erreicht).',
    'Family Link / Gemini: Entsperre Snapchat für {name} wieder (Sparpunkte-Stand: {balance} Pkt.).',
    2
  ),
  (
    '43333333-3333-4333-8333-433333333333',
    'Stufe 3: iPad & Konsole gesperrt',
    'iPad & Konsole',
    -30,
    true,
    'Family Link / Google Assistant: Sperre das iPad für {name} sofort und pausiere die Konsole (Sparpunkte-Stand: {balance} Pkt., Stufe -30 erreicht).',
    'Family Link / Google Assistant: Hebe die Sperre für iPad & Konsole für {name} wieder auf (Sparpunkte-Stand: {balance} Pkt.).',
    3
  )
on conflict (id) do nothing;

-- Aufgaben Helene (15)
insert into public.tasks (id, profile_id, title, description, category, approval_mode, due_weekdays, reward_gaming_minutes, reward_savings_points, penalty_points, is_mandatory, sort_order) values
  ('51111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111', 'Küche & Spülmaschine', 'Spülmaschine ausräumen, neues Geschirr einräumen und Flächen abwischen', 'Küche', 'parent_approval', '{1,2,3,4,5,6,7}', 20, 5, 5, true, 1),
  ('51111111-1111-4111-8111-111111111112', '11111111-1111-4111-8111-111111111111', 'Zimmer-Check', 'Wäsche in den Korb, Schreibtisch frei, kurz stoßlüften', 'Zimmer', 'trust_auto', '{1,3,5,7}', 15, 4, 4, true, 2),
  ('51111111-1111-4111-8111-111111111113', '11111111-1111-4111-8111-111111111111', 'Wäsche & Ordnung Flur', 'Schuhe ordentlich, Jacken aufhängen, eigene Wäsche wegräumen', 'Haushalt', 'trust_auto', '{2,4,6}', 15, 4, 4, true, 3)
on conflict (id) do nothing;

insert into public.subtasks (id, task_id, title, sort_order) values
  ('61111111-1111-4111-8111-111111111101', '51111111-1111-4111-8111-111111111111', 'Spülmaschine komplett ausräumen', 1),
  ('61111111-1111-4111-8111-111111111102', '51111111-1111-4111-8111-111111111111', 'Neues Geschirr einräumen', 2),
  ('61111111-1111-4111-8111-111111111103', '51111111-1111-4111-8111-111111111111', 'Arbeitsfläche & Spüle abwischen', 3),
  ('61111111-1111-4111-8111-111111111104', '51111111-1111-4111-8111-111111111112', 'Schmutzwäsche in den Korb', 1),
  ('61111111-1111-4111-8111-111111111105', '51111111-1111-4111-8111-111111111112', 'Schreibtisch ordentlich & Müll raus', 2),
  ('61111111-1111-4111-8111-111111111106', '51111111-1111-4111-8111-111111111112', '10 Minuten stoßlüften', 3),
  ('61111111-1111-4111-8111-111111111107', '51111111-1111-4111-8111-111111111113', 'Schuhe & Jacken im Flur ordentlich', 1),
  ('61111111-1111-4111-8111-111111111108', '51111111-1111-4111-8111-111111111113', 'Gefaltete Wäsche in den Schrank räumen', 2)
on conflict (id) do nothing;

-- Aufgaben Jacob (12)
insert into public.tasks (id, profile_id, title, description, category, approval_mode, due_weekdays, reward_gaming_minutes, reward_savings_points, penalty_points, is_mandatory, sort_order) values
  ('52222222-2222-4222-8222-222222222211', '22222222-2222-4222-8222-222222222222', 'Müll & Altpapier', 'Restmüll, Gelber Sack und Altpapier rausbringen', 'Haushalt', 'parent_approval', '{1,2,3,4,5,6,7}', 20, 5, 5, true, 1),
  ('52222222-2222-4222-8222-222222222212', '22222222-2222-4222-8222-222222222222', 'Zimmer-Basischeck', 'Boden frei, Kleidung verräumen, Bett richten', 'Zimmer', 'parent_approval', '{1,3,5,7}', 15, 4, 5, true, 2),
  ('52222222-2222-4222-8222-222222222213', '22222222-2222-4222-8222-222222222222', 'Esstisch & Wohnzimmer', 'Tisch abräumen, abwischen und Sofakissen richten', 'Küche', 'trust_auto', '{2,4,6}', 15, 4, 4, true, 3)
on conflict (id) do nothing;

insert into public.subtasks (id, task_id, title, sort_order) values
  ('62222222-2222-4222-8222-222222222201', '52222222-2222-4222-8222-222222222211', 'Mülleimer in der Küche leeren', 1),
  ('62222222-2222-4222-8222-222222222202', '52222222-2222-4222-8222-222222222211', 'Neuen Müllbeutel einsetzen', 2),
  ('62222222-2222-4222-8222-222222222203', '52222222-2222-4222-8222-222222222211', 'Altpapier in die blaue Tonne', 3),
  ('62222222-2222-4222-8222-222222222204', '52222222-2222-4222-8222-222222222212', 'Boden & Schreibtisch freiräumen', 1),
  ('62222222-2222-4222-8222-222222222205', '52222222-2222-4222-8222-222222222212', 'Kleidung wegräumen / Wäschekorb', 2),
  ('62222222-2222-4222-8222-222222222206', '52222222-2222-4222-8222-222222222213', 'Esstisch abräumen & abwischen', 1),
  ('62222222-2222-4222-8222-222222222207', '52222222-2222-4222-8222-222222222213', 'Wohnzimmer kurz aufräumen', 2)
on conflict (id) do nothing;

-- Aufgaben Eltern (Mama & Papa – sichtbarer Beitrag fürs Familien-Teamziel)
insert into public.tasks (id, profile_id, title, description, category, approval_mode, due_weekdays, reward_gaming_minutes, reward_savings_points, penalty_points, is_mandatory, sort_order) values
  ('53333333-3333-4333-8333-333333333311', '33333333-3333-4333-8333-333333333301', 'Wäsche waschen & aufhängen', 'Waschmaschine ansetzen, aufhängen und Trockner leeren', 'Wäsche', 'trust_auto', '{1,2,3,4,5,6,7}', 0, 6, 0, false, 1),
  ('53333333-3333-4333-8333-333333333312', '33333333-3333-4333-8333-333333333301', 'Einkauf & Vorrats-Check', 'Wocheneinkauf planen und Kühlschrank prüfen', 'Küche', 'trust_auto', '{1,3,5,6}', 0, 5, 0, false, 2),
  ('54444444-4444-4444-8444-444444444411', '33333333-3333-4333-8333-333333333302', 'Kochen & Küche abends klar', 'Abendessen zubereiten, Herd & Arbeitsplatte sauber', 'Küche', 'trust_auto', '{1,2,3,4,5,6,7}', 0, 6, 0, false, 1),
  ('54444444-4444-4444-8444-444444444412', '33333333-3333-4333-8333-333333333302', 'Bad & Handtücher-Check', 'Waschbecken, Spiegel und frische Handtücher', 'Bad', 'trust_auto', '{2,4,6,7}', 0, 5, 0, false, 2)
on conflict (id) do nothing;

insert into public.subtasks (id, task_id, title, sort_order) values
  ('63333333-3333-4333-8333-333333333301', '53333333-3333-4333-8333-333333333311', 'Maschine beladen & starten', 1),
  ('63333333-3333-4333-8333-333333333302', '53333333-3333-4333-8333-333333333311', 'Wäsche aufhängen / zusammenlegen', 2),
  ('63333333-3333-4333-8333-333333333303', '53333333-3333-4333-8333-333333333312', 'Einkaufsliste aktualisieren', 1),
  ('63333333-3333-4333-8333-333333333304', '53333333-3333-4333-8333-333333333312', 'Einkäufe verräumen', 2),
  ('64444444-4444-4444-8444-444444444401', '54444444-4444-4444-8444-444444444411', 'Abendessen zubereiten', 1),
  ('64444444-4444-4444-8444-444444444402', '54444444-4444-4444-8444-444444444411', 'Herd & Töpfe direkt klar Schiff', 2),
  ('64444444-4444-4444-8444-444444444403', '54444444-4444-4444-8444-444444444412', 'Waschbecken & Spiegel wischen', 1),
  ('64444444-4444-4444-8444-444444444404', '54444444-4444-4444-8444-444444444412', 'Frische Handtücher aufhängen', 2)
on conflict (id) do nothing;

-- Offene Aufgaben-Börse (Bonus-Pool: profile_id = NULL, für extra Motivation!)
insert into public.tasks (id, profile_id, title, description, category, approval_mode, due_weekdays, reward_gaming_minutes, reward_savings_points, penalty_points, is_mandatory, sort_order) values
  ('55555555-5555-4555-8555-555555555501', null, 'Flur & Wohnzimmer saugen', 'Staubsaugen im Erdgeschoss – ideal um extra Punkte zu holen', 'Bonus-Börse', 'parent_approval', '{}', 20, 8, 0, false, 10),
  ('55555555-5555-4555-8555-555555555502', null, 'Altglas & Pfand sortieren', 'Pfandflaschen in Kisten, Altglas bereitstellen', 'Bonus-Börse', 'trust_auto', '{}', 15, 6, 0, false, 11),
  ('55555555-5555-4555-8555-555555555503', null, 'Einkäufe komplett einräumen', 'Alle Taschen auspacken und Vorräte wegräumen', 'Bonus-Börse', 'trust_auto', '{}', 10, 5, 0, false, 12)
on conflict (id) do nothing;

insert into public.subtasks (id, task_id, title, sort_order) values
  ('65555555-5555-4555-8555-555555555501', '55555555-5555-4555-8555-555555555501', 'Boden freiräumen', 1),
  ('65555555-5555-4555-8555-555555555502', '55555555-5555-4555-8555-555555555501', 'Flur & Wohnzimmer gründlich saugen', 2),
  ('65555555-5555-4555-8555-555555555503', '55555555-5555-4555-8555-555555555502', 'Pfand sortieren & in Kiste stellen', 1),
  ('65555555-5555-4555-8555-555555555504', '55555555-5555-4555-8555-555555555502', 'Altglas nach Farbe in Tasche', 2),
  ('65555555-5555-4555-8555-555555555505', '55555555-5555-4555-8555-555555555503', 'Kühlware sofort in den Kühlschrank', 1),
  ('65555555-5555-4555-8555-555555555506', '55555555-5555-4555-8555-555555555503', 'Restliche Vorräte einsortieren', 2)
on conflict (id) do nothing;
