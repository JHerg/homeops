import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {
  formatShortGermanDate,
  getIsoWeekDates,
  getIsoWeekMondayIso,
  isTaskDueOnDate
} from '../src/lib/task-schedule.ts';

// Extrahiere auch die ES5-Funktionen aus public/kiosk.html für 100%-Paritätsprüfung
const kioskHtml = fs.readFileSync(path.resolve(process.cwd(), 'public', 'kiosk.html'), 'utf8');
const scriptMatch = kioskHtml.match(/<script[^>]*>([\s\S]*?)<\/script>/i);
assert.ok(scriptMatch, 'kiosk.html muss einen <script>-Block enthalten');

// Schneide die reinen Datums-/Intervall-Hilfsfunktionen aus kiosk.html aus und evaluiere sie in einer isolierten ES5-Sandbox
const jsSource = scriptMatch[1];
const startIdx = jsSource.indexOf('function pad2(');
const endIdx = jsSource.indexOf('function getQueryParam(');
assert.ok(startIdx >= 0 && endIdx > startIdx, 'Datumsfunktionen in kiosk.html nicht gefunden');

const kioskSandbox = {};
vm.runInNewContext(
  jsSource.slice(startIdx, endIdx) +
    '\nthis.kioskIsTaskDueOnDate = isTaskDueOnDate;\nthis.kioskGetIsoWeekDates = getIsoWeekDates;',
  kioskSandbox
);
const kioskIsTaskDueOnDate = kioskSandbox.kioskIsTaskDueOnDate;
const kioskGetIsoWeekDates = kioskSandbox.kioskGetIsoWeekDates;

let passed = 0;

function check(label, task, isoDate, expected) {
  const tsResult = isTaskDueOnDate(task, isoDate);
  const es5Result = kioskIsTaskDueOnDate(task, isoDate);
  assert.equal(tsResult, expected, `[TS] ${label} (${isoDate}): erwartet ${expected}, erhalten ${tsResult}`);
  assert.equal(es5Result, expected, `[ES5 kiosk.html] ${label} (${isoDate}): erwartet ${expected}, erhalten ${es5Result}`);
  passed += 1;
}

// 1. 53-KW-Jahreswechsel 2026 -> 2027 (2026 hat 53 ISO-Wochen; KW 53 = Mo 2026-12-28 .. So 2027-01-03)
const biweeklySat53 = { due_weekdays: [6], interval_weeks: 2, anchor_date: '2026-12-31' }; // Do in KW 53 -> Montag 2026-12-28
assert.equal(getIsoWeekMondayIso('2026-12-31'), '2026-12-28', 'Montag von KW 53 (2026)');
assert.equal(getIsoWeekMondayIso('2027-01-03'), '2026-12-28', 'Sonntag 2027-01-03 gehört noch zu KW 53 (2026)');
assert.equal(getIsoWeekMondayIso('2027-01-04'), '2027-01-04', 'Montag von KW 1 (2027)');

check('53-KW-Jahr: Woche vor Startwoche (KW 52)', biweeklySat53, '2026-12-26', false);
check('53-KW-Jahr: Startwoche KW 53 (Sa 2027-01-02)', biweeklySat53, '2027-01-02', true);
check('53-KW-Jahr: Falscher Wochentag in KW 53 (Fr 2027-01-01)', biweeklySat53, '2027-01-01', false);
check('53-KW-Jahr: Pause in KW 1 2027 (Sa 2027-01-09)', biweeklySat53, '2027-01-09', false);
check('53-KW-Jahr: Aktiv in KW 2 2027 (Sa 2027-01-16)', biweeklySat53, '2027-01-16', true);
check('53-KW-Jahr: Pause in KW 3 2027 (Sa 2027-01-23)', biweeklySat53, '2027-01-23', false);
check('53-KW-Jahr: Aktiv in KW 4 2027 (Sa 2027-01-30)', biweeklySat53, '2027-01-30', true);

// 2. Zweites 53-KW-Jahr 2020 -> 2021 (KW 53 = Mo 2020-12-28 .. So 2021-01-03)
const biweeklySun2020 = { due_weekdays: [7], interval_weeks: 2, anchor_date: '2020-12-31' };
check('53-KW-Jahr 2020/2021: Aktiv am 2021-01-03 (KW 53)', biweeklySun2020, '2021-01-03', true);
check('53-KW-Jahr 2020/2021: Pause am 2021-01-10 (KW 1)', biweeklySun2020, '2021-01-10', false);
check('53-KW-Jahr 2020/2021: Aktiv am 2021-01-17 (KW 2)', biweeklySun2020, '2021-01-17', true);

// 3. Normaler 52-KW-Jahreswechsel 2025 -> 2026 (Mo 2025-12-29 ist bereits KW 1 von 2026)
const biweeklyWed2025 = { due_weekdays: [3], interval_weeks: 2, anchor_date: '2025-12-31' };
check('52-KW-Jahreswechsel: Aktiv 2025-12-31 (Mi)', biweeklyWed2025, '2025-12-31', true);
check('52-KW-Jahreswechsel: Pause 2026-01-07 (Mi)', biweeklyWed2025, '2026-01-07', false);
check('52-KW-Jahreswechsel: Aktiv 2026-01-14 (Mi)', biweeklyWed2025, '2026-01-14', true);

// 4. Sommerzeit-Umstellung (Europe/Berlin: So 2026-03-29, 23h-Tag)
const dstSpring = { due_weekdays: [7], interval_weeks: 2, anchor_date: '2026-03-23' };
check('Sommerzeit-Umstellung: Aktiv am Umstellungstag 2026-03-29', dstSpring, '2026-03-29', true);
check('Sommerzeit-Umstellung: Pause 1 Woche später 2026-04-05', dstSpring, '2026-04-05', false);
check('Sommerzeit-Umstellung: Aktiv 2 Wochen später 2026-04-12', dstSpring, '2026-04-12', true);

// 5. Winterzeit-Umstellung (Europe/Berlin: So 2026-10-25, 25h-Tag)
const dstFall = { due_weekdays: [7], interval_weeks: 2, anchor_date: '2026-10-12' };
check('Winterzeit-Umstellung: Aktiv vor Umstellung 2026-10-18', dstFall, '2026-10-18', true);
check('Winterzeit-Umstellung: Pause am Umstellungstag 2026-10-25', dstFall, '2026-10-25', false);
check('Winterzeit-Umstellung: Aktiv nach Umstellung 2026-11-01', dstFall, '2026-11-01', true);

// 6. 3-Wochen- und 4-Wochen-Intervall über Zeitumstellung + Jahreswechsel
const every3Weeks = { due_weekdays: [1, 5], interval_weeks: 3, anchor_date: '2026-10-19' };
check('Alle 3 Wo.: Aktiv Mo 2026-10-19', every3Weeks, '2026-10-19', true);
check('Alle 3 Wo.: Aktiv Fr 2026-10-23 (gleiche Woche)', every3Weeks, '2026-10-23', true);
check('Alle 3 Wo.: Pause Mo 2026-10-26 (nach DST)', every3Weeks, '2026-10-26', false);
check('Alle 3 Wo.: Pause Mo 2026-11-02', every3Weeks, '2026-11-02', false);
check('Alle 3 Wo.: Aktiv Mo 2026-11-09', every3Weeks, '2026-11-09', true);

const every4Weeks = { due_weekdays: [6], interval_weeks: 4, anchor_date: '2026-12-12' };
check('Alle 4 Wo.: Aktiv Sa 2026-12-12', every4Weeks, '2026-12-12', true);
check('Alle 4 Wo.: Pause Sa 2027-01-02 (KW 53)', every4Weeks, '2027-01-02', false);
check('Alle 4 Wo.: Aktiv Sa 2027-01-09 (4 Wochen später über 53-KW-Jahr)', every4Weeks, '2027-01-09', true);

// 7. Bonus-Börse / flexibel (due_weekdays = []) bleibt immer fällig
const poolTask = { due_weekdays: [], interval_weeks: 2, anchor_date: '2027-06-01' };
check('Bonus-Börse: Immer verfügbar unabhängig von anchor_date/interval_weeks', poolTask, '2026-12-18', true);

// 8. Wochen-Dates-Berechnung (Diese Woche & Nächste Woche) + Parität TS vs ES5
const thisWeekTs = getIsoWeekDates('2026-12-31', 0);
const nextWeekTs = getIsoWeekDates('2026-12-31', 1);
assert.deepEqual(thisWeekTs, [
  '2026-12-28',
  '2026-12-29',
  '2026-12-30',
  '2026-12-31',
  '2027-01-01',
  '2027-01-02',
  '2027-01-03'
]);
assert.deepEqual(nextWeekTs, [
  '2027-01-04',
  '2027-01-05',
  '2027-01-06',
  '2027-01-07',
  '2027-01-08',
  '2027-01-09',
  '2027-01-10'
]);
assert.deepEqual(Array.from(kioskGetIsoWeekDates('2026-12-31', 0)), thisWeekTs);
assert.deepEqual(Array.from(kioskGetIsoWeekDates('2026-12-31', 1)), nextWeekTs);
assert.equal(formatShortGermanDate('2026-12-28'), '28.12.');

console.log(`✅ Alle ${passed} Intervall-Checks (53-KW-Jahr, Jahreswechsel, Sommer-/Winterzeit & TS/ES5-Parität) bestanden!`);
