const DAY_MS = 86_400_000;

export interface TaskScheduleFields {
  due_weekdays: number[];
  interval_weeks?: number | null;
  anchor_date?: string | null;
}

/**
 * Parst ein YYYY-MM-DD-Datum explizit per split('-') in einen UTC-Mitternachts-Timestamp.
 * Nutzt niemals lokales new Date(), damit Sommer-/Winterzeitumstellungen (23h-/25h-Tage)
 * keinerlei Rundungsfehler verursachen.
 */
export function parseIsoDateToUtcMs(isoDate: string): number {
  const parts = isoDate.trim().split('-');
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  return Date.UTC(y, m - 1, d);
}

export function formatUtcMsToIsoDate(utcMs: number): string {
  const dt = new Date(utcMs);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** ISO-Wochentag (1 = Montag .. 7 = Sonntag) rein in UTC. */
export function getIsoWeekdayUtc(isoDate: string): number {
  const utcDay = new Date(parseIsoDateToUtcMs(isoDate)).getUTCDay(); // 0 = So .. 6 = Sa
  return utcDay === 0 ? 7 : utcDay;
}

/** UTC-Timestamp des ISO-Wochenmontags für ein YYYY-MM-DD-Datum. */
export function getIsoWeekMondayUtcMs(isoDate: string): number {
  const utcMs = parseIsoDateToUtcMs(isoDate);
  const isoDow = getIsoWeekdayUtc(isoDate);
  return utcMs - (isoDow - 1) * DAY_MS;
}

/** ISO-Datum (YYYY-MM-DD) des Montags der ISO-Woche von isoDate (optional + weekOffset Wochen). */
export function getIsoWeekMondayIso(isoDate: string, weekOffset = 0): string {
  const mondayMs = getIsoWeekMondayUtcMs(isoDate) + weekOffset * 7 * DAY_MS;
  return formatUtcMsToIsoDate(mondayMs);
}

/** Verschiebt ein ISO-Datum (YYYY-MM-DD) um deltaDays Tage rein in UTC. */
export function shiftIsoDateUtc(isoDate: string, deltaDays: number): string {
  return formatUtcMsToIsoDate(parseIsoDateToUtcMs(isoDate) + deltaDays * DAY_MS);
}

/** Liefert die 7 konkreten ISO-Daten (Mo..So) der gewählten Woche (weekOffset = 0: diese Woche, 1: nächste Woche). */
export function getIsoWeekDates(referenceIsoDate: string, weekOffset = 0): string[] {
  const mondayMs = getIsoWeekMondayUtcMs(referenceIsoDate) + weekOffset * 7 * DAY_MS;
  const dates: string[] = [];
  for (let i = 0; i < 7; i++) {
    dates.push(formatUtcMsToIsoDate(mondayMs + i * DAY_MS));
  }
  return dates;
}

/** Formatiert YYYY-MM-DD kompakt als TT.MM. (ohne lokale Date-Konvertierung). */
export function formatShortGermanDate(isoDate: string): string {
  const parts = isoDate.trim().split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}.${parts[1]}.`;
}

/** Gibt eine kompakte Intervall-Kennzeichnung für mehrwöchige Aufgaben zurück (oder null bei wöchentlich). */
export function formatIntervalLabel(intervalWeeks: number, variant: 'short' | 'badge' = 'short'): string | null {
  const n = Math.max(1, Math.floor(Number(intervalWeeks) || 1));
  if (n <= 1) return null;
  if (variant === 'badge' && n === 2) return '14-tägig';
  return `alle ${n} Wo.`;
}

/**
 * Zentrale, zeitumstellungssichere Fälligkeitsprüfung (100% identisch zu SQL ensure_daily_task_runs):
 * - Bonus-Börse / flexible Aufgaben (due_weekdays.length === 0): immer verfügbar (kein Intervall-Filter).
 * - Wochentags-Aufgaben: due_weekdays muss den ISO-Wochentag von isoDate enthalten UND die
 *   Differenz der ISO-Wochenmontage ab anchor_date muss >= 0 und durch interval_weeks teilbar sein.
 */
export function isTaskDueOnDate(task: TaskScheduleFields, isoDate: string): boolean {
  if (!task.due_weekdays || task.due_weekdays.length === 0) {
    return true;
  }

  const isoDow = getIsoWeekdayUtc(isoDate);
  if (!task.due_weekdays.includes(isoDow)) {
    return false;
  }

  const intervalWeeks = Math.max(1, Math.floor(Number(task.interval_weeks) || 1));
  const anchorIso = (task.anchor_date || '').trim();
  if (!anchorIso) {
    return true;
  }

  const runMondayMs = getIsoWeekMondayUtcMs(isoDate);
  const anchorMondayMs = getIsoWeekMondayUtcMs(anchorIso);
  const diffDays = Math.round((runMondayMs - anchorMondayMs) / DAY_MS);
  const weekDiff = Math.floor(diffDays / 7);

  return weekDiff >= 0 && weekDiff % intervalWeeks === 0;
}
