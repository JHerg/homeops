-- ============================================================================
-- HomeOps Upgrade-Migration: Reine Haushalts- & Gamification-App für ALLE
-- (Eltern-Profile, Eltern-Aufgaben, Bonus-Börse / offener Pool, Wochenziel)
-- ============================================================================

alter table public.profiles
  add column if not exists role text not null default 'child' check (role in ('child', 'parent'));

alter table public.profiles
  alter column age drop not null;

alter table public.tasks
  alter column profile_id drop not null;

-- Aktualisierte ensure_daily_task_runs (ignoriert offene Pool-Aufgaben mit profile_id is null)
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

-- Neue RPC: Freie Aufgabe aus der Bonus-Börse für ein Familienmitglied schnappen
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

-- Aktualisierte toggle_subtask_and_evaluate (Eltern-Aufgaben gehen direkt in approved, Spielminuten nur für role = 'child')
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

grant execute on function public.claim_pool_task(uuid, uuid, date) to anon, authenticated;

insert into public.app_settings (key, value) values
  ('weekly_team_goal_points', '120'),
  ('weekly_team_goal_reward', 'Gemeinsamer Pizza- & Spieleabend am Wochenende'),
  ('household_note', 'Alle ziehen mit: Wer heute eine Aufgabe aus der Bonus-Börse schnappt, pusht auch das Familien-Wochenziel!')
on conflict (key) do nothing;

insert into public.profiles (id, slug, display_name, role, age, accent_color, gaming_minutes_balance, savings_points_balance, current_streak, best_streak, sort_order) values
  ('33333333-3333-4333-8333-333333333301', 'mama', 'Mama', 'parent', null, '#a78bfa', 0, 36, 5, 12, 3),
  ('33333333-3333-4333-8333-333333333302', 'papa', 'Papa', 'parent', null, '#f59e0b', 0, 32, 4, 10, 4)
on conflict (slug) do nothing;

-- Eltern-Aufgaben (Mama & Papa)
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

-- Offene Aufgaben-Börse (Bonus-Pool)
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
