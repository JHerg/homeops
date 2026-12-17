-- ============================================================================
-- HomeOps Migration: Übernommene Bonus-Börse-Aufgaben zurückgeben
-- Entfernt die heutige Übernahme (task_run) inkl. abgehakter Unterpunkte,
-- sofern die Aufgabe aus der Bonus-Börse stammt und noch offen ist
-- (nicht eingereicht, nicht erledigt, kein Punktabzug).
-- ============================================================================

create or replace function public.release_pool_task(p_task_run_id uuid)
returns boolean
language plpgsql
security definer
as $$
declare
  v_run public.task_runs;
  v_task public.tasks;
begin
  select * into v_run
  from public.task_runs
  where id = p_task_run_id
  for update;

  if not found then
    return false;
  end if;

  select * into v_task
  from public.tasks
  where id = v_run.task_id;

  if not found or v_task.profile_id is not null then
    raise exception 'Nur Aufgaben aus der Bonus-Börse können zurückgegeben werden';
  end if;

  if v_run.status not in ('open', 'in_progress', 'rejected') or v_run.reward_granted = true then
    raise exception 'Aufgabe kann im Status % nicht mehr zurückgegeben werden', v_run.status;
  end if;

  delete from public.task_runs
  where id = v_run.id;

  return true;
end;
$$;

grant execute on function public.release_pool_task(uuid) to anon, authenticated;
