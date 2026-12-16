// Supabase Edge Function: Google-Kalender (.ics) & Open-Meteo Wetter-Sync (Köln)
// Umgebungsvariablen:
//   GOOGLE_ICAL_URL           (erforderlich für Kalender-Sync: Google .ics-Feed)
//   SUPABASE_URL              (automatisch in Supabase Edge Functions gesetzt)
//   SUPABASE_SERVICE_ROLE_KEY (automatisch in Supabase Edge Functions gesetzt)
//   CALENDAR_SYNC_SECRET      (optional: schützt Cron-Aufrufe via Header x-sync-secret)
//   DEFAULT_TIMEZONE          (optional, Default: Europe/Berlin)
//   WEATHER_LAT               (optional, Default: 50.9375 = Köln)
//   WEATHER_LON               (optional, Default: 6.9603 = Köln)
//   WEATHER_LOCATION_NAME     (optional, Default: Köln)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-sync-secret',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS'
};

interface ParsedIcalDate {
  date: Date;
  allDay: boolean;
}

interface RawVEvent {
  uid: string;
  summary: string;
  description: string | null;
  location: string | null;
  status: string;
  dtstartRaw: string;
  dtstartParams: Record<string, string>;
  dtendRaw: string | null;
  dtendParams: Record<string, string>;
  rrule: string | null;
  exdates: string[];
  recurrenceId: string | null;
}

interface CalendarRow {
  external_uid: string;
  title: string;
  description: string | null;
  location: string | null;
  starts_at: string;
  ends_at: string | null;
  all_day: boolean;
  calendar_source: string;
  assigned_profile_slug: string;
  synced_at: string;
}

function unfoldIcalLines(icsText: string): string[] {
  const normalized = icsText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = normalized.split('\n');
  const unfolded: string[] = [];

  for (const line of rawLines) {
    if ((line.startsWith(' ') || line.startsWith('\t')) && unfolded.length > 0) {
      unfolded[unfolded.length - 1] += line.slice(1);
    } else if (line.length > 0) {
      unfolded.push(line);
    }
  }
  return unfolded;
}

function unescapeIcalText(value: string): string {
  return value
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

function splitPropertyLine(line: string): { name: string; params: Record<string, string>; value: string } | null {
  const colonIdx = line.indexOf(':');
  if (colonIdx === -1) return null;

  const left = line.slice(0, colonIdx);
  const value = line.slice(colonIdx + 1);
  const parts = left.split(';');
  const name = parts[0].toUpperCase();
  const params: Record<string, string> = {};

  for (let i = 1; i < parts.length; i++) {
    const eqIdx = parts[i].indexOf('=');
    if (eqIdx > 0) {
      const k = parts[i].slice(0, eqIdx).toUpperCase();
      const v = parts[i].slice(eqIdx + 1).replace(/^"|"$/g, '');
      params[k] = v;
    }
  }
  return { name, params, value };
}

function getTimezoneOffsetMs(utcGuess: Date, timeZone: string): number {
  try {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
    const parts = dtf.formatToParts(utcGuess);
    const map: Record<string, number> = {};
    for (const p of parts) {
      if (p.type !== 'literal') {
        map[p.type] = Number(p.value);
      }
    }
    const hour = map.hour === 24 ? 0 : map.hour;
    const asUtc = Date.UTC(map.year, map.month - 1, map.day, hour, map.minute, map.second);
    return asUtc - utcGuess.getTime();
  } catch {
    return 0;
  }
}

function zonedDateTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string
): Date {
  const utcGuess = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  const offset1 = getTimezoneOffsetMs(utcGuess, timeZone);
  const adjusted = new Date(utcGuess.getTime() - offset1);
  const offset2 = getTimezoneOffsetMs(adjusted, timeZone);
  return new Date(utcGuess.getTime() - offset2);
}

function parseIcalDate(
  raw: string,
  params: Record<string, string>,
  defaultTz: string
): ParsedIcalDate | null {
  const clean = raw.trim();
  const isAllDay = params.VALUE === 'DATE' || /^\d{8}$/.test(clean);

  if (isAllDay) {
    const m = clean.match(/^(\d{4})(\d{2})(\d{2})/);
    if (!m) return null;
    const dt = zonedDateTimeToUtc(Number(m[1]), Number(m[2]), Number(m[3]), 0, 0, 0, defaultTz);
    return { date: dt, allDay: true };
  }

  const m = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
  if (!m) return null;

  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = Number(m[6]);
  const isUtc = m[7] === 'Z';

  if (isUtc) {
    return { date: new Date(Date.UTC(year, month - 1, day, hour, minute, second)), allDay: false };
  }

  const tz = params.TZID || defaultTz;
  return { date: zonedDateTimeToUtc(year, month - 1, day, hour, minute, second, tz), allDay: false };
}

function parseVEvents(icsText: string): RawVEvent[] {
  const lines = unfoldIcalLines(icsText);
  const events: RawVEvent[] = [];
  let current: Partial<RawVEvent> | null = null;
  let inAlarm = false;

  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') {
      current = { exdates: [], dtstartParams: {}, dtendParams: {}, status: 'CONFIRMED' };
      inAlarm = false;
      continue;
    }
    if (line === 'BEGIN:VALARM') {
      inAlarm = true;
      continue;
    }
    if (line === 'END:VALARM') {
      inAlarm = false;
      continue;
    }
    if (line === 'END:VEVENT') {
      if (current && current.uid && current.dtstartRaw) {
        events.push({
          uid: current.uid,
          summary: current.summary || 'Ohne Titel',
          description: current.description ?? null,
          location: current.location ?? null,
          status: current.status || 'CONFIRMED',
          dtstartRaw: current.dtstartRaw,
          dtstartParams: current.dtstartParams || {},
          dtendRaw: current.dtendRaw ?? null,
          dtendParams: current.dtendParams || {},
          rrule: current.rrule ?? null,
          exdates: current.exdates || [],
          recurrenceId: current.recurrenceId ?? null
        });
      }
      current = null;
      continue;
    }

    if (!current || inAlarm) continue;

    const prop = splitPropertyLine(line);
    if (!prop) continue;

    switch (prop.name) {
      case 'UID':
        current.uid = prop.value.trim();
        break;
      case 'SUMMARY':
        current.summary = unescapeIcalText(prop.value);
        break;
      case 'DESCRIPTION':
        current.description = unescapeIcalText(prop.value) || null;
        break;
      case 'LOCATION':
        current.location = unescapeIcalText(prop.value) || null;
        break;
      case 'STATUS':
        current.status = prop.value.trim().toUpperCase();
        break;
      case 'DTSTART':
        current.dtstartRaw = prop.value.trim();
        current.dtstartParams = prop.params;
        break;
      case 'DTEND':
        current.dtendRaw = prop.value.trim();
        current.dtendParams = prop.params;
        break;
      case 'RRULE':
        current.rrule = prop.value.trim();
        break;
      case 'RECURRENCE-ID':
        current.recurrenceId = prop.value.trim();
        break;
      case 'EXDATE': {
        const items = prop.value.split(',').map((s) => s.trim()).filter(Boolean);
        current.exdates = [...(current.exdates || []), ...items];
        break;
      }
      default:
        break;
    }
  }

  return events;
}

const BYDAY_MAP: Record<string, number> = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6
};

function parseRRule(rule: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of rule.split(';')) {
    const [k, v] = part.split('=');
    if (k && v) out[k.toUpperCase()] = v.toUpperCase();
  }
  return out;
}

function expandEventInstances(
  ev: RawVEvent,
  windowStart: Date,
  windowEnd: Date,
  defaultTz: string
): Array<{ uid: string; start: Date; end: Date | null; allDay: boolean }> {
  const startParsed = parseIcalDate(ev.dtstartRaw, ev.dtstartParams, defaultTz);
  if (!startParsed) return [];

  const endParsed = ev.dtendRaw ? parseIcalDate(ev.dtendRaw, ev.dtendParams, defaultTz) : null;
  const durationMs = endParsed ? Math.max(0, endParsed.date.getTime() - startParsed.date.getTime()) : 0;

  if (!ev.rrule) {
    const endDate = endParsed ? endParsed.date : null;
    const effectiveEnd = endDate ?? new Date(startParsed.date.getTime() + 60 * 60 * 1000);
    if (effectiveEnd >= windowStart && startParsed.date <= windowEnd) {
      const uidSuffix = ev.recurrenceId ? `#${ev.recurrenceId}` : '';
      return [{ uid: `${ev.uid}${uidSuffix}`, start: startParsed.date, end: endDate, allDay: startParsed.allDay }];
    }
    return [];
  }

  const rrule = parseRRule(ev.rrule);
  const freq = rrule.FREQ;
  const interval = Math.max(1, Number(rrule.INTERVAL || '1') || 1);
  const countLimit = rrule.COUNT ? Math.max(1, Number(rrule.COUNT) || 1) : 500;
  const untilParsed = rrule.UNTIL ? parseIcalDate(rrule.UNTIL, {}, defaultTz) : null;
  const effectiveUntil = untilParsed && untilParsed.date < windowEnd ? untilParsed.date : windowEnd;

  const exDateTimes = new Set<number>();
  for (const ex of ev.exdates) {
    const p = parseIcalDate(ex, ev.dtstartParams, defaultTz);
    if (p) exDateTimes.add(p.date.getTime());
  }

  const instances: Array<{ uid: string; start: Date; end: Date | null; allDay: boolean }> = [];
  const byDays = rrule.BYDAY
    ? rrule.BYDAY.split(',')
        .map((d) => d.replace(/[^A-Z]/g, ''))
        .map((d) => BYDAY_MAP[d])
        .filter((n) => n !== undefined)
    : [];

  let cursor = new Date(startParsed.date.getTime());
  let emitted = 0;
  let guard = 0;

  const pushIfInWindow = (candidate: Date) => {
    if (candidate < startParsed.date) return;
    if (candidate > effectiveUntil) return;
    if (exDateTimes.has(candidate.getTime())) return;
    emitted += 1;
    if (emitted > countLimit) return;

    const candEnd = durationMs > 0 ? new Date(candidate.getTime() + durationMs) : null;
    const effectiveEnd = candEnd ?? new Date(candidate.getTime() + 60 * 60 * 1000);
    if (effectiveEnd >= windowStart && candidate <= windowEnd) {
      const stamp = candidate.toISOString().slice(0, 10);
      instances.push({
        uid: `${ev.uid}#${stamp}`,
        start: candidate,
        end: candEnd,
        allDay: startParsed.allDay
      });
    }
  };

  while (cursor <= effectiveUntil && emitted < countLimit && guard < 1500) {
    guard += 1;

    if (freq === 'WEEKLY' && byDays.length > 0) {
      // Woche ab Wochenanfang (Montag) durchgehen
      const weekBase = new Date(cursor.getTime());
      const jsDay = weekBase.getUTCDay();
      const diffToMonday = jsDay === 0 ? -6 : 1 - jsDay;
      weekBase.setUTCDate(weekBase.getUTCDate() + diffToMonday);

      for (let offset = 0; offset < 7; offset++) {
        const candidate = new Date(weekBase.getTime());
        candidate.setUTCDate(weekBase.getUTCDate() + offset);
        if (byDays.includes(candidate.getUTCDay())) {
          pushIfInWindow(candidate);
        }
      }
      cursor.setUTCDate(cursor.getUTCDate() + 7 * interval);
    } else {
      pushIfInWindow(new Date(cursor.getTime()));
      if (freq === 'DAILY') {
        cursor.setUTCDate(cursor.getUTCDate() + interval);
      } else if (freq === 'WEEKLY') {
        cursor.setUTCDate(cursor.getUTCDate() + 7 * interval);
      } else if (freq === 'MONTHLY') {
        cursor.setUTCMonth(cursor.getUTCMonth() + interval);
      } else if (freq === 'YEARLY') {
        cursor.setUTCFullYear(cursor.getUTCFullYear() + interval);
      } else {
        break;
      }
    }
  }

  return instances;
}

function detectAssignedProfile(summary: string, description: string | null): string {
  const haystack = `${summary} ${description ?? ''}`.toLowerCase();
  const hasHelene = /\bhelene\b/.test(haystack);
  const hasJacob = /\b(jacob|jakob)\b/.test(haystack);
  if (hasHelene && !hasJacob) return 'helene';
  if (hasJacob && !hasHelene) return 'jacob';
  return 'family';
}

function mapWmoWeatherCode(code: number): string {
  if (code === 0) return 'Klar & sonnig';
  if (code === 1) return 'Überwiegend klar';
  if (code === 2) return 'Teilweise bewölkt';
  if (code === 3) return 'Stark bewölkt';
  if (code === 45 || code === 48) return 'Neblig';
  if (code === 51 || code === 53 || code === 55) return 'Nieselregen';
  if (code === 56 || code === 57) return 'Gefrierender Niesel';
  if (code === 61) return 'Leichter Regen';
  if (code === 63) return 'Regen';
  if (code === 65) return 'Starker Regen';
  if (code === 66 || code === 67) return 'Gefrierender Regen';
  if (code === 71 || code === 73 || code === 75 || code === 77) return 'Schneefall';
  if (code === 80 || code === 81 || code === 82) return 'Regenschauer';
  if (code === 85 || code === 86) return 'Schneeschauer';
  if (code === 95 || code === 96 || code === 99) return 'Gewitter';
  return 'Wechselhaft';
}

interface WeatherRow {
  forecast_date: string;
  day_offset: number;
  location_name: string;
  weather_code: number;
  condition_label: string;
  temp_min_c: number;
  temp_max_c: number;
  precipitation_probability_max: number;
  precipitation_sum_mm: number;
  source: string;
  recorded_at: string;
}

async function syncOpenMeteoWeather(
  supabase: ReturnType<typeof createClient>
): Promise<{ ok: boolean; synced: number; location: string; error?: string }> {
  const lat = Deno.env.get('WEATHER_LAT')?.trim() || '50.9375';
  const lon = Deno.env.get('WEATHER_LON')?.trim() || '6.9603';
  const locationName = Deno.env.get('WEATHER_LOCATION_NAME')?.trim() || 'Köln';

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}` +
    `&longitude=${encodeURIComponent(lon)}` +
    `&daily=weather_code,temperature_2m_min,temperature_2m_max,precipitation_probability_max,precipitation_sum` +
    `&forecast_days=2&timezone=auto`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'HomeOps-Weather-Sync/1.0' }
    });
    if (!res.ok) {
      throw new Error(`Open-Meteo HTTP ${res.status}`);
    }
    const payload = await res.json();
    const daily = payload?.daily;
    if (!daily || !Array.isArray(daily.time) || daily.time.length === 0) {
      throw new Error('Open-Meteo Antwort enthält keine Tageswerte.');
    }

    const recordedAt = new Date().toISOString();
    const rows: WeatherRow[] = [];
    const maxDays = Math.min(2, daily.time.length);
    for (let i = 0; i < maxDays; i++) {
      const code = Number(daily.weather_code?.[i] ?? 0);
      rows.push({
        forecast_date: String(daily.time[i]),
        day_offset: i,
        location_name: locationName,
        weather_code: code,
        condition_label: mapWmoWeatherCode(code),
        temp_min_c: Number(Number(daily.temperature_2m_min?.[i] ?? 0).toFixed(1)),
        temp_max_c: Number(Number(daily.temperature_2m_max?.[i] ?? 0).toFixed(1)),
        precipitation_probability_max: Math.round(Number(daily.precipitation_probability_max?.[i] ?? 0)),
        precipitation_sum_mm: Number(Number(daily.precipitation_sum?.[i] ?? 0).toFixed(1)),
        source: 'open-meteo',
        recorded_at: recordedAt
      });
    }

    const { error: upsertErr } = await supabase
      .from('weather_snapshot')
      .upsert(rows, { onConflict: 'forecast_date' });
    if (upsertErr) {
      throw new Error(`weather_snapshot Upsert fehlgeschlagen: ${upsertErr.message}`);
    }

    if (rows[0]?.forecast_date) {
      await supabase
        .from('weather_snapshot')
        .delete()
        .lt('forecast_date', rows[0].forecast_date);
    }

    return { ok: true, synced: rows.length, location: locationName };
  } catch (err) {
    return {
      ok: false,
      synced: 0,
      location: locationName,
      error: err instanceof Error ? err.message : String(err)
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const syncSecret = Deno.env.get('CALENDAR_SYNC_SECRET');
    if (syncSecret) {
      const provided = req.headers.get('x-sync-secret');
      if (provided && provided !== syncSecret) {
        return new Response(JSON.stringify({ ok: false, error: 'Unauthorized sync secret' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
    }

    let scope = new URL(req.url).searchParams.get('scope') || 'all';
    if (req.method === 'POST') {
      try {
        const body = await req.json();
        if (body && typeof body.scope === 'string') {
          scope = body.scope;
        }
      } catch {
        // leerer Body ist erlaubt -> Default 'all'
      }
    }

    const icalUrl = Deno.env.get('GOOGLE_ICAL_URL')?.trim();
    const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim();
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim();
    const defaultTz = Deno.env.get('DEFAULT_TIMEZONE')?.trim() || 'Europe/Berlin';

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ ok: false, error: 'SUPABASE_URL oder SUPABASE_SERVICE_ROLE_KEY fehlt.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey);

    let weatherResult: { ok: boolean; synced: number; location: string; error?: string } | null = null;
    if (scope === 'all' || scope === 'weather') {
      weatherResult = await syncOpenMeteoWeather(supabase);
    }

    let calendarSynced = 0;
    let calendarDeleted = 0;
    let calendarSkipped: string | null = null;
    const now = new Date();
    const windowStart = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const windowEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    if (scope === 'all' || scope === 'calendar') {
      if (!icalUrl) {
        if (scope === 'calendar') {
          return new Response(
            JSON.stringify({ ok: false, error: 'GOOGLE_ICAL_URL ist nicht als Secret hinterlegt.' }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        calendarSkipped = 'GOOGLE_ICAL_URL nicht gesetzt – nur Wetter synchronisiert.';
      } else {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 15000);
        let icsText: string;

        try {
          const feedRes = await fetch(icalUrl, {
            signal: controller.signal,
            headers: { 'User-Agent': 'HomeOps-Calendar-Sync/1.0' }
          });
          if (!feedRes.ok) {
            throw new Error(`Google iCal Feed HTTP ${feedRes.status}`);
          }
          icsText = await feedRes.text();
        } finally {
          clearTimeout(timeoutId);
        }

        const syncedAt = now.toISOString();
        const rawEvents = parseVEvents(icsText);
        const rowsByUid = new Map<string, CalendarRow>();

        for (const ev of rawEvents) {
          if (ev.status === 'CANCELLED') continue;
          const instances = expandEventInstances(ev, windowStart, windowEnd, defaultTz);
          for (const inst of instances) {
            rowsByUid.set(inst.uid, {
              external_uid: inst.uid,
              title: ev.summary.slice(0, 200),
              description: ev.description ? ev.description.slice(0, 1000) : null,
              location: ev.location ? ev.location.slice(0, 200) : null,
              starts_at: inst.start.toISOString(),
              ends_at: inst.end ? inst.end.toISOString() : null,
              all_day: inst.allDay,
              calendar_source: 'google_ical',
              assigned_profile_slug: detectAssignedProfile(ev.summary, ev.description),
              synced_at: syncedAt
            });
          }
        }

        const rows = Array.from(rowsByUid.values());
        calendarSynced = rows.length;

        if (rows.length > 0) {
          const { error: upsertError } = await supabase
            .from('calendar_events')
            .upsert(rows, { onConflict: 'external_uid' });
          if (upsertError) {
            throw new Error(`Upsert fehlgeschlagen: ${upsertError.message}`);
          }
        }

        const { data: existingRows, error: fetchError } = await supabase
          .from('calendar_events')
          .select('id, external_uid')
          .eq('calendar_source', 'google_ical')
          .gte('starts_at', windowStart.toISOString())
          .lte('starts_at', windowEnd.toISOString());

        if (!fetchError && existingRows) {
          const staleIds = existingRows
            .filter((r) => !rowsByUid.has(r.external_uid))
            .map((r) => r.id);

          if (staleIds.length > 0) {
            const { error: delError } = await supabase
              .from('calendar_events')
              .delete()
              .in('id', staleIds);
            if (!delError) {
              calendarDeleted = staleIds.length;
            }
          }
        }
      }
    }

    return new Response(
      JSON.stringify({
        ok: true,
        scope,
        synced: calendarSynced,
        deleted: calendarDeleted,
        calendarSkipped,
        weather: weatherResult,
        windowStart: windowStart.toISOString(),
        windowEnd: windowEnd.toISOString()
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return new Response(JSON.stringify({ ok: false, error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
