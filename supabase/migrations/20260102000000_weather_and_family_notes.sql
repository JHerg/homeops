-- ============================================================================
-- HomeOps Migration: Wetter-Snapshot (Köln: Heute & Morgen) + Familien-Notiz
-- ============================================================================

create table if not exists public.weather_snapshot (
  id uuid primary key default gen_random_uuid(),
  forecast_date date not null unique,
  day_offset integer not null default 0 check (day_offset >= 0 and day_offset <= 7),
  location_name text not null default 'Köln',
  weather_code integer not null default 0,
  condition_label text not null,
  temp_min_c numeric(4, 1) not null,
  temp_max_c numeric(4, 1) not null,
  precipitation_probability_max integer not null default 0,
  precipitation_sum_mm numeric(5, 1) not null default 0,
  source text not null default 'open-meteo',
  recorded_at timestamptz not null default now()
);

create index if not exists idx_weather_snapshot_date on public.weather_snapshot(forecast_date asc);

alter table public.weather_snapshot enable row level security;

drop policy if exists "homeops_all_weather_snapshot" on public.weather_snapshot;
create policy "homeops_all_weather_snapshot" on public.weather_snapshot
  for all to anon, authenticated using (true) with check (true);

insert into public.app_settings (key, value) values
  ('family_note', 'Abendessen heute um 18:45 Uhr · Sportsachen für morgen bitte rechtzeitig packen.'),
  ('weekly_hint', 'Wochenende: Familien-Ausflug oder Filmabend gemeinsam abstimmen.')
on conflict (key) do nothing;

insert into public.weather_snapshot (
  forecast_date, day_offset, location_name, weather_code, condition_label,
  temp_min_c, temp_max_c, precipitation_probability_max, precipitation_sum_mm, source
) values
  (current_date, 0, 'Köln', 2, 'Teilweise bewölkt', 4.0, 9.5, 25, 0.4, 'seed'),
  (current_date + 1, 1, 'Köln', 61, 'Leichter Regen', 3.5, 8.0, 70, 3.8, 'seed')
on conflict (forecast_date) do nothing;
