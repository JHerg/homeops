-- ============================================================================
-- HomeOps Migration: Mehrwöchige Aufgaben-Intervalle (z. B. 14-tägig)
-- Ergänzt interval_weeks & anchor_date auf public.tasks und erweitert
-- public.ensure_daily_task_runs(p_run_date) um ISO-Wochen-Intervallprüfung.
-- Idempotent ausführbar – bestehende Aufgaben bleiben wöchentlich (interval_weeks = 1).
-- ============================================================================

-- 1. Neue Spalten auf public.tasks
alter table public.tasks
  add column if not exists interval_weeks integer not null default 1
  check (interval_weeks >= 1);

alter table public.tasks
  add column if not exists anchor_date date not null default current_date;

-- 2. Aktualisierte ensure_daily_task_runs (Basis: 20260103000000_pure_household_gamification.sql)
--    - Ignoriert weiterhin offene Bonus-Börse-Aufgaben (profile_id is null)
--    - Flexible Aufgaben (cardinality(due_weekdays) = 0) bleiben immer verfügbar
--    - Wochentags-Aufgaben (v_dow = any(due_weekdays)) werden nur in aktiven
--      Intervall-Wochen ab anchor_date (bezogen auf ISO-Wochenmontag) erzeugt
create or replace function public.ensure_daily_task_runs(p_run_date date default current_date)
returns integer
language plpgsql
security definer
as $$
declare
  v_dow integer := extract(isodow from p_run_date)::integer;
  v_run_monday date := date_trunc('week', p_run_date)::date;
  v_inserted integer := 0;
begin
  insert into public.task_runs (task_id, profile_id, run_date, status)
  select t.id, t.profile_id, p_run_date, 'open'
  from public.tasks t
  where t.is_active = true
    and t.profile_id is not null
    and (
      cardinality(t.due_weekdays) = 0
      or (
        v_dow = any(t.due_weekdays)
        and v_run_monday >= date_trunc('week', t.anchor_date)::date
        and (((v_run_monday - date_trunc('week', t.anchor_date)::date) / 7) % t.interval_weeks) = 0
      )
    )
  on conflict (task_id, run_date) do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted;
end;
$$;

grant execute on function public.ensure_daily_task_runs(date) to anon, authenticated;
