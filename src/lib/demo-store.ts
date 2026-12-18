import type {
  AppSettingsMap,
  DashboardData,
  EscalationRule,
  EscalationRuleInput,
  LedgerEntryType,
  MilestoneInput,
  PointLedgerEntry,
  Profile,
  RewardMilestone,
  RewardRequest,
  Subtask,
  Task,
  TaskInput,
  TaskRun
} from '../types/homeops';
import {
  getIsoWeekMondayIso,
  getIsoWeekdayUtc,
  isTaskDueOnDate,
  shiftIsoDateUtc
} from './task-schedule';

const STORAGE_KEY = 'homeops_household_demo_v3';

interface DemoState {
  profiles: Profile[];
  tasks: Task[];
  subtasks: Subtask[];
  taskRuns: TaskRun[];
  milestones: RewardMilestone[];
  rewardRequests: RewardRequest[];
  escalationRules: EscalationRule[];
  ledger: PointLedgerEntry[];
  settings: AppSettingsMap;
}

function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'demo-' + Math.random().toString(36).slice(2, 11) + '-' + Date.now().toString(36);
}

export function getLocalIsoDate(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  return shiftIsoDateUtc(isoDate, deltaDays);
}

export function getIsoWeekdayFromIsoDate(isoDate: string): number {
  return getIsoWeekdayUtc(isoDate);
}

function buildInitialDemoState(today: string): DemoState {
  const nowIso = new Date().toISOString();
  const heleneId = '11111111-1111-4111-8111-111111111111';
  const jacobId = '22222222-2222-4222-8222-222222222222';
  const mamaId = '33333333-3333-4333-8333-333333333301';
  const papaId = '33333333-3333-4333-8333-333333333302';

  const todayMonday = getIsoWeekMondayIso(today);

  const tasks: Task[] = [
    // Helene (15)
    {
      id: '51111111-1111-4111-8111-111111111111',
      profile_id: heleneId,
      title: 'Küche & Spülmaschine',
      description: 'Spülmaschine ausräumen, neues Geschirr einräumen und Flächen abwischen',
      category: 'Küche',
      approval_mode: 'parent_approval',
      due_weekdays: [1, 2, 3, 4, 5, 6, 7],
      interval_weeks: 1,
      anchor_date: todayMonday,
      reward_gaming_minutes: 20,
      reward_savings_points: 5,
      penalty_points: 5,
      is_mandatory: true,
      is_active: true,
      sort_order: 1
    },
    {
      id: '51111111-1111-4111-8111-111111111112',
      profile_id: heleneId,
      title: 'Zimmer-Check',
      description: 'Schmutzwäsche in den Korb, Schreibtisch frei, kurz stoßlüften',
      category: 'Zimmer',
      approval_mode: 'trust_auto',
      due_weekdays: [1, 2, 3, 4, 5, 6, 7],
      interval_weeks: 1,
      anchor_date: todayMonday,
      reward_gaming_minutes: 15,
      reward_savings_points: 4,
      penalty_points: 4,
      is_mandatory: true,
      is_active: true,
      sort_order: 2
    },
    {
      id: '51111111-1111-4111-8111-111111111113',
      profile_id: heleneId,
      title: 'Wäsche & Ordnung Flur',
      description: 'Schuhe ordentlich, Jacken aufhängen, eigene Wäsche wegräumen',
      category: 'Haushalt',
      approval_mode: 'trust_auto',
      due_weekdays: [1, 2, 3, 4, 5, 6, 7],
      interval_weeks: 1,
      anchor_date: todayMonday,
      reward_gaming_minutes: 15,
      reward_savings_points: 4,
      penalty_points: 4,
      is_mandatory: true,
      is_active: true,
      sort_order: 3
    },
    // Jacob (12)
    {
      id: '52222222-2222-4222-8222-222222222211',
      profile_id: jacobId,
      title: 'Müll & Altpapier',
      description: 'Küchenmüll leeren, neuen Beutel einlegen und Papier rausbringen',
      category: 'Haushalt',
      approval_mode: 'parent_approval',
      due_weekdays: [1, 2, 3, 4, 5, 6, 7],
      interval_weeks: 1,
      anchor_date: todayMonday,
      reward_gaming_minutes: 20,
      reward_savings_points: 5,
      penalty_points: 5,
      is_mandatory: true,
      is_active: true,
      sort_order: 1
    },
    {
      id: '52222222-2222-4222-8222-222222222212',
      profile_id: jacobId,
      title: 'Zimmer-Basischeck',
      description: 'Boden & Schreibtisch freiräumen, Kleidung wegräumen',
      category: 'Zimmer',
      approval_mode: 'parent_approval',
      due_weekdays: [1, 2, 3, 4, 5, 6, 7],
      interval_weeks: 1,
      anchor_date: todayMonday,
      reward_gaming_minutes: 15,
      reward_savings_points: 4,
      penalty_points: 5,
      is_mandatory: true,
      is_active: true,
      sort_order: 2
    },
    {
      id: '52222222-2222-4222-8222-222222222213',
      profile_id: jacobId,
      title: 'Esstisch & Wohnzimmer',
      description: 'Tisch abräumen, abwischen und Sofakissen richten',
      category: 'Küche',
      approval_mode: 'trust_auto',
      due_weekdays: [1, 2, 3, 4, 5, 6, 7],
      interval_weeks: 1,
      anchor_date: todayMonday,
      reward_gaming_minutes: 15,
      reward_savings_points: 4,
      penalty_points: 4,
      is_mandatory: true,
      is_active: true,
      sort_order: 3
    },
    // Mama
    {
      id: '53333333-3333-4333-8333-333333333311',
      profile_id: mamaId,
      title: 'Wäsche waschen & aufhängen',
      description: 'Waschmaschine starten, aufhängen und Trockner leeren',
      category: 'Wäsche',
      approval_mode: 'trust_auto',
      due_weekdays: [1, 2, 3, 4, 5, 6, 7],
      interval_weeks: 1,
      anchor_date: todayMonday,
      reward_gaming_minutes: 0,
      reward_savings_points: 6,
      penalty_points: 0,
      is_mandatory: false,
      is_active: true,
      sort_order: 1
    },
    {
      id: '53333333-3333-4333-8333-333333333312',
      profile_id: mamaId,
      title: 'Einkauf & Vorrats-Check',
      description: 'Wocheneinkauf koordinieren und Vorräte verräumen',
      category: 'Küche',
      approval_mode: 'trust_auto',
      due_weekdays: [1, 2, 3, 4, 5, 6, 7],
      interval_weeks: 1,
      anchor_date: todayMonday,
      reward_gaming_minutes: 0,
      reward_savings_points: 5,
      penalty_points: 0,
      is_mandatory: false,
      is_active: true,
      sort_order: 2
    },
    // Papa
    {
      id: '54444444-4444-4444-8444-444444444411',
      profile_id: papaId,
      title: 'Kochen & Küche abends klar',
      description: 'Abendessen zubereiten, Herd & Arbeitsfläche sauber',
      category: 'Küche',
      approval_mode: 'trust_auto',
      due_weekdays: [1, 2, 3, 4, 5, 6, 7],
      interval_weeks: 1,
      anchor_date: todayMonday,
      reward_gaming_minutes: 0,
      reward_savings_points: 6,
      penalty_points: 0,
      is_mandatory: false,
      is_active: true,
      sort_order: 1
    },
    {
      id: '54444444-4444-4444-8444-444444444412',
      profile_id: papaId,
      title: 'Bad & Handtücher-Check',
      description: 'Waschbecken, Spiegel und frische Handtücher',
      category: 'Bad',
      approval_mode: 'trust_auto',
      due_weekdays: [1, 2, 3, 4, 5, 6, 7],
      interval_weeks: 1,
      anchor_date: todayMonday,
      reward_gaming_minutes: 0,
      reward_savings_points: 5,
      penalty_points: 0,
      is_mandatory: false,
      is_active: true,
      sort_order: 2
    },
    // Bonus-Börse (profile_id = null -> jedes Familienmitglied kann schnappen!)
    {
      id: '55555555-5555-4555-8555-555555555501',
      profile_id: null,
      title: 'Flur & Wohnzimmer saugen',
      description: 'Staubsaugen im Erdgeschoss – ideal für Extra-Punkte & Teamziel',
      category: 'Bonus-Börse',
      approval_mode: 'parent_approval',
      due_weekdays: [],
      interval_weeks: 1,
      anchor_date: todayMonday,
      reward_gaming_minutes: 20,
      reward_savings_points: 8,
      penalty_points: 0,
      is_mandatory: false,
      is_active: true,
      sort_order: 10
    },
    {
      id: '55555555-5555-4555-8555-555555555502',
      profile_id: null,
      title: 'Altglas & Pfand sortieren',
      description: 'Pfandflaschen in Kisten, Altglas bereitstellen',
      category: 'Bonus-Börse',
      approval_mode: 'trust_auto',
      due_weekdays: [],
      interval_weeks: 1,
      anchor_date: todayMonday,
      reward_gaming_minutes: 15,
      reward_savings_points: 6,
      penalty_points: 0,
      is_mandatory: false,
      is_active: true,
      sort_order: 11
    },
    {
      id: '55555555-5555-4555-8555-555555555503',
      profile_id: null,
      title: 'Einkäufe komplett einräumen',
      description: 'Alle Taschen auspacken und Vorräte einsortieren',
      category: 'Bonus-Börse',
      approval_mode: 'trust_auto',
      due_weekdays: [],
      interval_weeks: 1,
      anchor_date: todayMonday,
      reward_gaming_minutes: 10,
      reward_savings_points: 5,
      penalty_points: 0,
      is_mandatory: false,
      is_active: true,
      sort_order: 12
    }
  ];

  const subtasks: Subtask[] = [
    { id: '61111111-1111-4111-8111-111111111101', task_id: tasks[0].id, title: 'Spülmaschine komplett ausräumen', sort_order: 1 },
    { id: '61111111-1111-4111-8111-111111111102', task_id: tasks[0].id, title: 'Neues Geschirr einräumen', sort_order: 2 },
    { id: '61111111-1111-4111-8111-111111111103', task_id: tasks[0].id, title: 'Arbeitsfläche & Spüle abwischen', sort_order: 3 },
    { id: '61111111-1111-4111-8111-111111111104', task_id: tasks[1].id, title: 'Schmutzwäsche in den Korb', sort_order: 1 },
    { id: '61111111-1111-4111-8111-111111111105', task_id: tasks[1].id, title: 'Schreibtisch ordentlich & Müll raus', sort_order: 2 },
    { id: '61111111-1111-4111-8111-111111111106', task_id: tasks[1].id, title: '10 Minuten stoßlüften', sort_order: 3 },
    { id: '61111111-1111-4111-8111-111111111107', task_id: tasks[2].id, title: 'Schuhe & Jacken im Flur ordentlich', sort_order: 1 },
    { id: '61111111-1111-4111-8111-111111111108', task_id: tasks[2].id, title: 'Eigene Wäsche in den Schrank räumen', sort_order: 2 },
    { id: '62222222-2222-4222-8222-222222222201', task_id: tasks[3].id, title: 'Mülleimer in der Küche leeren', sort_order: 1 },
    { id: '62222222-2222-4222-8222-222222222202', task_id: tasks[3].id, title: 'Neuen Müllbeutel einsetzen', sort_order: 2 },
    { id: '62222222-2222-4222-8222-222222222203', task_id: tasks[3].id, title: 'Altpapier in die blaue Tonne', sort_order: 3 },
    { id: '62222222-2222-4222-8222-222222222204', task_id: tasks[4].id, title: 'Boden & Schreibtisch freiräumen', sort_order: 1 },
    { id: '62222222-2222-4222-8222-222222222205', task_id: tasks[4].id, title: 'Kleidung wegräumen / Wäschekorb', sort_order: 2 },
    { id: '62222222-2222-4222-8222-222222222206', task_id: tasks[5].id, title: 'Esstisch abräumen & abwischen', sort_order: 1 },
    { id: '62222222-2222-4222-8222-222222222207', task_id: tasks[5].id, title: 'Wohnzimmer kurz aufräumen', sort_order: 2 },
    { id: '63333333-3333-4333-8333-333333333301', task_id: tasks[6].id, title: 'Maschine beladen & starten', sort_order: 1 },
    { id: '63333333-3333-4333-8333-333333333302', task_id: tasks[6].id, title: 'Wäsche aufhängen / zusammenlegen', sort_order: 2 },
    { id: '63333333-3333-4333-8333-333333333303', task_id: tasks[7].id, title: 'Einkaufsliste aktualisieren', sort_order: 1 },
    { id: '63333333-3333-4333-8333-333333333304', task_id: tasks[7].id, title: 'Einkäufe verräumen', sort_order: 2 },
    { id: '64444444-4444-4444-8444-444444444401', task_id: tasks[8].id, title: 'Abendessen zubereiten', sort_order: 1 },
    { id: '64444444-4444-4444-8444-444444444402', task_id: tasks[8].id, title: 'Herd & Töpfe direkt klar Schiff', sort_order: 2 },
    { id: '64444444-4444-4444-8444-444444444403', task_id: tasks[9].id, title: 'Waschbecken & Spiegel wischen', sort_order: 1 },
    { id: '64444444-4444-4444-8444-444444444404', task_id: tasks[9].id, title: 'Frische Handtücher aufhängen', sort_order: 2 },
    { id: '65555555-5555-4555-8555-555555555501', task_id: tasks[10].id, title: 'Boden freiräumen', sort_order: 1 },
    { id: '65555555-5555-4555-8555-555555555502', task_id: tasks[10].id, title: 'Flur & Wohnzimmer gründlich saugen', sort_order: 2 },
    { id: '65555555-5555-4555-8555-555555555503', task_id: tasks[11].id, title: 'Pfand sortieren & in Kiste stellen', sort_order: 1 },
    { id: '65555555-5555-4555-8555-555555555504', task_id: tasks[11].id, title: 'Altglas nach Farbe in Tasche', sort_order: 2 },
    { id: '65555555-5555-4555-8555-555555555505', task_id: tasks[12].id, title: 'Kühlware sofort in den Kühlschrank', sort_order: 1 },
    { id: '65555555-5555-4555-8555-555555555506', task_id: tasks[12].id, title: 'Restliche Vorräte einsortieren', sort_order: 2 }
  ];

  // Realistische Rückblick-Durchläufe der letzten 4 Tage für 7-Tage-Konstanz & Familien-Wochenziel
  const historicalRuns: TaskRun[] = [];
  for (let offset = -4; offset <= -1; offset++) {
    const d = shiftIsoDate(today, offset);
    historicalRuns.push(
      {
        id: `hist-h-${offset}`,
        task_id: tasks[0].id,
        profile_id: heleneId,
        run_date: d,
        status: 'approved',
        completed_subtask_ids: [subtasks[0].id, subtasks[1].id, subtasks[2].id],
        submitted_at: nowIso,
        reviewed_at: nowIso,
        parent_comment: null,
        reward_granted: true,
        penalty_applied: false
      },
      {
        id: `hist-h2-${offset}`,
        task_id: tasks[1].id,
        profile_id: heleneId,
        run_date: d,
        status: offset === -2 ? 'open' : 'approved',
        completed_subtask_ids: offset === -2 ? [] : [subtasks[3].id, subtasks[4].id, subtasks[5].id],
        submitted_at: nowIso,
        reviewed_at: nowIso,
        parent_comment: null,
        reward_granted: offset !== -2,
        penalty_applied: false
      },
      {
        id: `hist-j-${offset}`,
        task_id: tasks[3].id,
        profile_id: jacobId,
        run_date: d,
        status: offset === -1 ? 'overdue_penalized' : 'approved',
        completed_subtask_ids: offset === -1 ? [] : [subtasks[8].id, subtasks[9].id, subtasks[10].id],
        submitted_at: nowIso,
        reviewed_at: nowIso,
        parent_comment: null,
        reward_granted: offset !== -1,
        penalty_applied: offset === -1
      },
      {
        id: `hist-m-${offset}`,
        task_id: tasks[6].id,
        profile_id: mamaId,
        run_date: d,
        status: 'approved',
        completed_subtask_ids: [subtasks[15].id, subtasks[16].id],
        submitted_at: nowIso,
        reviewed_at: nowIso,
        parent_comment: null,
        reward_granted: true,
        penalty_applied: false
      },
      {
        id: `hist-p-${offset}`,
        task_id: tasks[8].id,
        profile_id: papaId,
        run_date: d,
        status: 'approved',
        completed_subtask_ids: [subtasks[19].id, subtasks[20].id],
        submitted_at: nowIso,
        reviewed_at: nowIso,
        parent_comment: null,
        reward_granted: true,
        penalty_applied: false
      }
    );
  }

  const todayRuns: TaskRun[] = [
    {
      id: '71111111-1111-4111-8111-111111111101',
      task_id: tasks[0].id,
      profile_id: heleneId,
      run_date: today,
      status: 'pending_approval',
      completed_subtask_ids: [subtasks[0].id, subtasks[1].id, subtasks[2].id],
      submitted_at: nowIso,
      reviewed_at: null,
      parent_comment: null,
      reward_granted: false,
      penalty_applied: false
    },
    {
      id: '71111111-1111-4111-8111-111111111102',
      task_id: tasks[1].id,
      profile_id: heleneId,
      run_date: today,
      status: 'in_progress',
      completed_subtask_ids: [subtasks[3].id],
      submitted_at: null,
      reviewed_at: null,
      parent_comment: null,
      reward_granted: false,
      penalty_applied: false
    },
    {
      id: '71111111-1111-4111-8111-111111111103',
      task_id: tasks[2].id,
      profile_id: heleneId,
      run_date: today,
      status: 'open',
      completed_subtask_ids: [],
      submitted_at: null,
      reviewed_at: null,
      parent_comment: null,
      reward_granted: false,
      penalty_applied: false
    },
    {
      id: '72222222-2222-4222-8222-222222222201',
      task_id: tasks[3].id,
      profile_id: jacobId,
      run_date: today,
      status: 'in_progress',
      completed_subtask_ids: [subtasks[8].id],
      submitted_at: null,
      reviewed_at: null,
      parent_comment: null,
      reward_granted: false,
      penalty_applied: false
    },
    {
      id: '72222222-2222-4222-8222-222222222202',
      task_id: tasks[4].id,
      profile_id: jacobId,
      run_date: today,
      status: 'open',
      completed_subtask_ids: [],
      submitted_at: null,
      reviewed_at: null,
      parent_comment: null,
      reward_granted: false,
      penalty_applied: false
    },
    {
      id: '72222222-2222-4222-8222-222222222203',
      task_id: tasks[5].id,
      profile_id: jacobId,
      run_date: today,
      status: 'open',
      completed_subtask_ids: [],
      submitted_at: null,
      reviewed_at: null,
      parent_comment: null,
      reward_granted: false,
      penalty_applied: false
    },
    {
      id: '73333333-3333-4333-8333-333333333301',
      task_id: tasks[6].id,
      profile_id: mamaId,
      run_date: today,
      status: 'approved',
      completed_subtask_ids: [subtasks[15].id, subtasks[16].id],
      submitted_at: nowIso,
      reviewed_at: nowIso,
      parent_comment: null,
      reward_granted: true,
      penalty_applied: false
    },
    {
      id: '73333333-3333-4333-8333-333333333302',
      task_id: tasks[7].id,
      profile_id: mamaId,
      run_date: today,
      status: 'open',
      completed_subtask_ids: [],
      submitted_at: null,
      reviewed_at: null,
      parent_comment: null,
      reward_granted: false,
      penalty_applied: false
    },
    {
      id: '74444444-4444-4444-8444-444444444401',
      task_id: tasks[8].id,
      profile_id: papaId,
      run_date: today,
      status: 'in_progress',
      completed_subtask_ids: [subtasks[19].id],
      submitted_at: null,
      reviewed_at: null,
      parent_comment: null,
      reward_granted: false,
      penalty_applied: false
    },
    {
      id: '74444444-4444-4444-8444-444444444402',
      task_id: tasks[9].id,
      profile_id: papaId,
      run_date: today,
      status: 'open',
      completed_subtask_ids: [],
      submitted_at: null,
      reviewed_at: null,
      parent_comment: null,
      reward_granted: false,
      penalty_applied: false
    }
  ];

  return {
    profiles: [
      {
        id: heleneId,
        slug: 'helene',
        display_name: 'Helene',
        role: 'child',
        age: 15,
        accent_color: '#38bdf8',
        gaming_minutes_balance: 45,
        savings_points_balance: 28,
        current_streak: 4,
        best_streak: 9,
        active_gaming_started_at: null,
        active_gaming_paused_seconds: 0,
        sort_order: 1,
        created_at: nowIso,
        updated_at: nowIso
      },
      {
        id: jacobId,
        slug: 'jacob',
        display_name: 'Jacob',
        role: 'child',
        age: 12,
        accent_color: '#34d399',
        gaming_minutes_balance: 30,
        savings_points_balance: -12,
        current_streak: 0,
        best_streak: 6,
        active_gaming_started_at: null,
        active_gaming_paused_seconds: 0,
        sort_order: 2,
        created_at: nowIso,
        updated_at: nowIso
      },
      {
        id: mamaId,
        slug: 'mama',
        display_name: 'Mama',
        role: 'parent',
        age: null,
        accent_color: '#a78bfa',
        gaming_minutes_balance: 0,
        savings_points_balance: 36,
        current_streak: 5,
        best_streak: 12,
        active_gaming_started_at: null,
        active_gaming_paused_seconds: 0,
        sort_order: 3,
        created_at: nowIso,
        updated_at: nowIso
      },
      {
        id: papaId,
        slug: 'papa',
        display_name: 'Papa',
        role: 'parent',
        age: null,
        accent_color: '#f59e0b',
        gaming_minutes_balance: 0,
        savings_points_balance: 32,
        current_streak: 4,
        best_streak: 10,
        active_gaming_started_at: null,
        active_gaming_paused_seconds: 0,
        sort_order: 4,
        created_at: nowIso,
        updated_at: nowIso
      }
    ],
    tasks,
    subtasks,
    taskRuns: [...historicalRuns, ...todayRuns],
    milestones: [
      { id: '35555555-5555-4555-8555-555555555501', profile_id: null, title: '+15 Spielminuten', description: '10 Sparpunkte gegen 15 Extra-Spielminuten eintauschen', points_required: 10, reward_gaming_minutes: 15, sort_order: 0, is_active: true },
      { id: '35555555-5555-4555-8555-555555555502', profile_id: null, title: '+30 Spielminuten', description: '18 Sparpunkte gegen 30 Extra-Spielminuten eintauschen', points_required: 18, reward_gaming_minutes: 30, sort_order: 1, is_active: true },
      { id: '31111111-1111-4111-8111-111111111111', profile_id: null, title: 'Süßigkeiten nach Wahl', description: 'Freie Auswahl beim nächsten Einkauf', points_required: 20, reward_gaming_minutes: 0, sort_order: 2, is_active: true },
      { id: '32222222-2222-4222-8222-222222222222', profile_id: null, title: 'Essen nach Wahl', description: 'Wunschgericht für die Familie bestimmen', points_required: 35, reward_gaming_minutes: 0, sort_order: 3, is_active: true },
      { id: '33333333-3333-4333-8333-333333333333', profile_id: null, title: 'Familienfilm', description: 'Filmabend inkl. Wunschfilm & Snacks', points_required: 50, reward_gaming_minutes: 0, sort_order: 4, is_active: true },
      { id: '34444444-4444-4444-8444-344444444444', profile_id: null, title: 'Wunsch-Ausflug', description: 'Gemeinsamer Tagesausflug nach Wahl', points_required: 100, reward_gaming_minutes: 0, sort_order: 5, is_active: true }
    ],
    rewardRequests: [],
    escalationRules: [
      {
        id: '41111111-1111-4111-8111-111111111111',
        profile_id: null,
        label: 'Stufe 1: WhatsApp gesperrt',
        affected_target: 'WhatsApp',
        threshold_points: -10,
        blocks_gaming: false,
        lock_template: 'Family Link / Gemini: Sperre WhatsApp für {name} ab sofort (Sparpunkte-Stand: {balance} Pkt., Stufe -10 erreicht).',
        unlock_template: 'Family Link / Gemini: Entsperre WhatsApp für {name} wieder (Sparpunkte-Stand: {balance} Pkt.).',
        sort_order: 1,
        is_active: true
      },
      {
        id: '42222222-2222-4222-8222-222222222222',
        profile_id: null,
        label: 'Stufe 2: Snapchat gesperrt',
        affected_target: 'Snapchat',
        threshold_points: -20,
        blocks_gaming: false,
        lock_template: 'Family Link / Gemini: Sperre Snapchat für {name} ab sofort (Sparpunkte-Stand: {balance} Pkt., Stufe -20 erreicht).',
        unlock_template: 'Family Link / Gemini: Entsperre Snapchat für {name} wieder (Sparpunkte-Stand: {balance} Pkt.).',
        sort_order: 2,
        is_active: true
      },
      {
        id: '43333333-3333-4333-8333-333333333333',
        profile_id: null,
        label: 'Stufe 3: iPad & Konsole gesperrt',
        affected_target: 'iPad & Konsole',
        threshold_points: -30,
        blocks_gaming: true,
        lock_template: 'Family Link / Google Assistant: Sperre das iPad für {name} sofort und pausiere die Konsole (Sparpunkte-Stand: {balance} Pkt., Stufe -30 erreicht).',
        unlock_template: 'Family Link / Google Assistant: Hebe die Sperre für iPad & Konsole für {name} wieder auf (Sparpunkte-Stand: {balance} Pkt.).',
        sort_order: 3,
        is_active: true
      }
    ],
    ledger: [
      {
        id: 'a1111111-1111-4111-8111-111111111101',
        profile_id: heleneId,
        entry_type: 'task_reward',
        gaming_minutes_delta: 20,
        savings_points_delta: 5,
        reason: 'Freigegeben: Küche & Spülmaschine',
        related_task_run_id: null,
        created_by: 'parent',
        created_at: nowIso
      },
      {
        id: 'a3333333-3333-4333-8333-333333333301',
        profile_id: mamaId,
        entry_type: 'task_reward',
        gaming_minutes_delta: 0,
        savings_points_delta: 6,
        reason: 'Direkt-Gutschrift: Wäsche waschen & aufhängen',
        related_task_run_id: null,
        created_by: 'auto',
        created_at: nowIso
      },
      {
        id: 'a2222222-2222-4222-8222-222222222201',
        profile_id: jacobId,
        entry_type: 'penalty',
        gaming_minutes_delta: 0,
        savings_points_delta: -5,
        reason: 'Überfällig: Müll & Altpapier (gestern)',
        related_task_run_id: null,
        created_by: 'system',
        created_at: nowIso
      }
    ],
    settings: {
      parent_pin: (import.meta.env.VITE_DEFAULT_PARENT_PIN as string | undefined) || '1234',
      household_name: 'HomeOps',
      kiosk_poll_seconds: 120,
      weekly_team_goal_points: 120,
      weekly_team_goal_reward: 'Gemeinsamer Pizza- & Spieleabend am Wochenende',
      household_note: 'Alle ziehen mit: Bonus-Börse-Aufgaben bringen Extra-Sparpunkte & füllen das Familien-Wochenziel!'
    }
  };
}

function loadDemoState(runDate: string): DemoState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoState;
      if (!Array.isArray(parsed.rewardRequests)) {
        parsed.rewardRequests = [];
      }
      parsed.tasks = (parsed.tasks ?? []).map((t) => ({
        ...t,
        interval_weeks: Math.max(1, Math.floor(Number(t.interval_weeks) || 1)),
        anchor_date: (t.anchor_date || '').trim() || getIsoWeekMondayIso(runDate)
      }));
      parsed.milestones = (parsed.milestones ?? []).map((m) => ({
        ...m,
        profile_id: m.profile_id ?? null,
        reward_gaming_minutes: Number(m.reward_gaming_minutes) || 0
      }));
      parsed.escalationRules = (parsed.escalationRules ?? []).map((r) => ({
        ...r,
        profile_id: r.profile_id ?? null
      }));
      ensureRunsInState(parsed, runDate);
      return parsed;
    }
  } catch {
    // ignore corrupted local storage
  }
  const initial = buildInitialDemoState(runDate);
  ensureRunsInState(initial, runDate);
  saveDemoState(initial);
  return initial;
}

function saveDemoState(state: DemoState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

function ensureRunsInState(state: DemoState, runDate: string): void {
  let changed = false;
  for (const task of state.tasks) {
    if (!task.is_active || !task.profile_id) continue;
    if (!isTaskDueOnDate(task, runDate)) continue;
    const exists = state.taskRuns.some((r) => r.task_id === task.id && r.run_date === runDate);
    if (!exists) {
      state.taskRuns.push({
        id: uid(),
        task_id: task.id,
        profile_id: task.profile_id,
        run_date: runDate,
        status: 'open',
        completed_subtask_ids: [],
        submitted_at: null,
        reviewed_at: null,
        parent_comment: null,
        reward_granted: false,
        penalty_applied: false
      });
      changed = true;
    }
  }
  if (changed) saveDemoState(state);
}

export const demoStore = {
  getDashboard(runDate: string): DashboardData {
    const state = loadDemoState(runDate);
    const weekStart = shiftIsoDate(runDate, -6);
    const pendingApprovals = state.taskRuns.filter((r) => r.status === 'pending_approval');

    return {
      mode: 'demo',
      runDate,
      profiles: [...state.profiles].sort((a, b) => a.sort_order - b.sort_order),
      tasks: [...state.tasks].sort((a, b) => a.sort_order - b.sort_order),
      subtasks: [...state.subtasks].sort((a, b) => a.sort_order - b.sort_order),
      taskRuns: state.taskRuns.filter((r) => r.run_date === runDate),
      weeklyRuns: state.taskRuns.filter((r) => r.run_date >= weekStart && r.run_date <= runDate),
      pendingApprovals,
      milestones: [...state.milestones].sort((a, b) => a.points_required - b.points_required),
      rewardRequests: [...state.rewardRequests].sort((a, b) => b.requested_at.localeCompare(a.requested_at)),
      escalationRules: [...state.escalationRules].sort((a, b) => b.threshold_points - a.threshold_points),
      ledger: [...state.ledger].sort((a, b) => b.created_at.localeCompare(a.created_at)),
      settings: state.settings
    };
  },

  claimPoolTask(taskId: string, profileId: string, runDate: string): TaskRun {
    const state = loadDemoState(runDate);
    const existing = state.taskRuns.find((r) => r.task_id === taskId && r.run_date === runDate);
    if (existing) return existing;

    const run: TaskRun = {
      id: uid(),
      task_id: taskId,
      profile_id: profileId,
      run_date: runDate,
      status: 'open',
      completed_subtask_ids: [],
      submitted_at: null,
      reviewed_at: null,
      parent_comment: null,
      reward_granted: false,
      penalty_applied: false
    };
    state.taskRuns.push(run);
    saveDemoState(state);
    return run;
  },

  releasePoolTask(taskRunId: string, runDate: string): boolean {
    const state = loadDemoState(runDate);
    const run = state.taskRuns.find((r) => r.id === taskRunId);
    if (!run) return false;
    const task = state.tasks.find((t) => t.id === run.task_id);
    if (!task || task.profile_id !== null) {
      throw new Error('Nur Aufgaben aus der Bonus-Börse können zurückgegeben werden.');
    }
    if (!['open', 'in_progress', 'rejected'].includes(run.status) || run.reward_granted) {
      throw new Error('Eingereichte oder erledigte Aufgaben können nicht mehr zurückgegeben werden.');
    }
    state.taskRuns = state.taskRuns.filter((r) => r.id !== taskRunId);
    saveDemoState(state);
    return true;
  },

  toggleSubtask(taskRunId: string, subtaskId: string, runDate: string): TaskRun {
    const state = loadDemoState(runDate);
    const run = state.taskRuns.find((r) => r.id === taskRunId);
    if (!run) throw new Error('Aufgaben-Durchlauf nicht gefunden');
    if (run.status === 'approved' || run.status === 'overdue_penalized') return run;

    const task = state.tasks.find((t) => t.id === run.task_id);
    if (!task) throw new Error('Aufgabe nicht gefunden');
    const profile = state.profiles.find((p) => p.id === run.profile_id);

    const exists = run.completed_subtask_ids.includes(subtaskId);
    run.completed_subtask_ids = exists
      ? run.completed_subtask_ids.filter((id) => id !== subtaskId)
      : [...run.completed_subtask_ids, subtaskId];

    const taskSubtasks = state.subtasks.filter((s) => s.task_id === task.id);
    const doneCount = taskSubtasks.filter((s) => run.completed_subtask_ids.includes(s.id)).length;
    const nowIso = new Date().toISOString();

    if (taskSubtasks.length > 0 && doneCount >= taskSubtasks.length) {
      if (task.approval_mode === 'trust_auto' || profile?.role === 'parent') {
        run.status = 'approved';
        run.submitted_at = run.submitted_at ?? nowIso;
        run.reviewed_at = nowIso;
        if (!run.reward_granted) {
          run.reward_granted = true;
          const gamingDelta = profile?.role === 'child' ? task.reward_gaming_minutes : 0;
          if (profile) {
            profile.gaming_minutes_balance += gamingDelta;
            profile.savings_points_balance += task.reward_savings_points;
            profile.current_streak += 1;
            profile.best_streak = Math.max(profile.best_streak, profile.current_streak);
          }
          state.ledger.unshift({
            id: uid(),
            profile_id: run.profile_id,
            entry_type: 'task_reward',
            gaming_minutes_delta: gamingDelta,
            savings_points_delta: task.reward_savings_points,
            reason: `Direkt-Gutschrift: ${task.title}`,
            related_task_run_id: run.id,
            created_by: 'auto',
            created_at: nowIso
          });
        }
      } else {
        run.status = 'pending_approval';
        run.submitted_at = nowIso;
      }
    } else if (doneCount > 0) {
      run.status = 'in_progress';
      run.submitted_at = null;
    } else {
      run.status = 'open';
      run.submitted_at = null;
    }

    saveDemoState(state);
    return run;
  },

  completeAllSubtasks(taskRunId: string, runDate: string): TaskRun {
    const state = loadDemoState(runDate);
    const run = state.taskRuns.find((r) => r.id === taskRunId);
    if (!run) throw new Error('Aufgaben-Durchlauf nicht gefunden');
    if (run.status === 'approved' || run.status === 'overdue_penalized') return run;

    const task = state.tasks.find((t) => t.id === run.task_id);
    if (!task) throw new Error('Aufgabe nicht gefunden');

    const taskSubtasks = state.subtasks.filter((s) => s.task_id === task.id);
    let lastRun = run;
    for (const sub of taskSubtasks) {
      if (!lastRun.completed_subtask_ids.includes(sub.id)) {
        lastRun = this.toggleSubtask(taskRunId, sub.id, runDate);
      }
    }
    return lastRun;
  },

  reviewTaskRun(taskRunId: string, decision: 'approve' | 'reject', comment: string | null, runDate: string): TaskRun {
    const state = loadDemoState(runDate);
    const run = state.taskRuns.find((r) => r.id === taskRunId);
    if (!run) throw new Error('Aufgaben-Durchlauf nicht gefunden');
    const task = state.tasks.find((t) => t.id === run.task_id);
    if (!task) throw new Error('Aufgabe nicht gefunden');

    const nowIso = new Date().toISOString();
    run.reviewed_at = nowIso;

    if (decision === 'approve') {
      run.status = 'approved';
      run.parent_comment = comment?.trim() || null;
      if (!run.reward_granted) {
        run.reward_granted = true;
        const profile = state.profiles.find((p) => p.id === run.profile_id);
        const gamingDelta = profile?.role === 'child' ? task.reward_gaming_minutes : 0;
        if (profile) {
          profile.gaming_minutes_balance += gamingDelta;
          profile.savings_points_balance += task.reward_savings_points;
          profile.current_streak += 1;
          profile.best_streak = Math.max(profile.best_streak, profile.current_streak);
        }
        state.ledger.unshift({
          id: uid(),
          profile_id: run.profile_id,
          entry_type: 'task_reward',
          gaming_minutes_delta: gamingDelta,
          savings_points_delta: task.reward_savings_points,
          reason: `Freigegeben: ${task.title}`,
          related_task_run_id: run.id,
          created_by: 'parent',
          created_at: nowIso
        });
      }
    } else {
      run.status = 'rejected';
      run.parent_comment = comment?.trim() || 'Bitte noch einmal prüfen.';
    }

    saveDemoState(state);
    return run;
  },

  adjustBalance(
    profileId: string,
    gamingDelta: number,
    savingsDelta: number,
    reason: string,
    entryType: LedgerEntryType,
    createdBy: string,
    runDate: string
  ): Profile {
    const state = loadDemoState(runDate);
    const profile = state.profiles.find((p) => p.id === profileId);
    if (!profile) throw new Error('Profil nicht gefunden');

    profile.gaming_minutes_balance = Math.max(0, profile.gaming_minutes_balance + gamingDelta);
    profile.savings_points_balance += savingsDelta;
    if (entryType === 'penalty' && savingsDelta < 0) {
      profile.current_streak = 0;
    }

    state.ledger.unshift({
      id: uid(),
      profile_id: profileId,
      entry_type: entryType,
      gaming_minutes_delta: gamingDelta,
      savings_points_delta: savingsDelta,
      reason,
      related_task_run_id: null,
      created_by: createdBy,
      created_at: new Date().toISOString()
    });

    saveDemoState(state);
    return profile;
  },

  updateGamingSession(
    profileId: string,
    startedAt: string | null,
    pausedSeconds: number,
    runDate: string
  ): Profile {
    const state = loadDemoState(runDate);
    const profile = state.profiles.find((p) => p.id === profileId);
    if (!profile) throw new Error('Profil nicht gefunden');
    profile.active_gaming_started_at = startedAt;
    profile.active_gaming_paused_seconds = Math.max(0, Math.floor(pausedSeconds));
    saveDemoState(state);
    return profile;
  },

  finishGamingSession(profileId: string, usedMinutes: number | null, runDate: string): Profile {
    const state = loadDemoState(runDate);
    const profile = state.profiles.find((p) => p.id === profileId);
    if (!profile) throw new Error('Profil nicht gefunden');

    let elapsed = Math.max(0, profile.active_gaming_paused_seconds || 0);
    if (profile.active_gaming_started_at) {
      elapsed += Math.max(0, Math.floor((Date.now() - new Date(profile.active_gaming_started_at).getTime()) / 1000));
    }
    const requested =
      usedMinutes !== null && usedMinutes > 0
        ? usedMinutes
        : elapsed > 0
          ? Math.max(1, Math.ceil(elapsed / 60))
          : 0;
    const deduct = Math.min(Math.max(0, profile.gaming_minutes_balance), Math.max(0, requested));

    profile.active_gaming_started_at = null;
    profile.active_gaming_paused_seconds = 0;
    profile.gaming_minutes_balance = Math.max(0, profile.gaming_minutes_balance - deduct);

    if (deduct > 0) {
      state.ledger.unshift({
        id: uid(),
        profile_id: profileId,
        entry_type: 'gaming_spend',
        gaming_minutes_delta: -deduct,
        savings_points_delta: 0,
        reason: `Spielzeit genutzt (${deduct} Min.)`,
        related_task_run_id: null,
        created_by: 'child',
        created_at: new Date().toISOString()
      });
    }

    saveDemoState(state);
    return profile;
  },

  requestReward(
    profileId: string,
    milestoneId: string,
    childNote: string | null,
    runDate: string
  ): RewardRequest {
    const state = loadDemoState(runDate);
    const profile = state.profiles.find((p) => p.id === profileId);
    if (!profile) throw new Error('Profil nicht gefunden');
    const milestone = state.milestones.find((m) => m.id === milestoneId && m.is_active);
    if (!milestone) throw new Error('Prämie nicht gefunden');
    if (milestone.profile_id !== null && milestone.profile_id !== profileId) {
      throw new Error('Diese Prämie gilt nur für ein anderes Familienmitglied.');
    }

    const reserved = state.rewardRequests
      .filter((r) => r.profile_id === profileId && r.status === 'pending')
      .reduce((sum, r) => sum + r.points_cost, 0);
    const available = profile.savings_points_balance - reserved;

    if (available < milestone.points_required) {
      throw new Error(
        `Nicht genügend freie Sparpunkte (verfügbar: ${available} Pkt., reserviert: ${reserved} Pkt., benötigt: ${milestone.points_required} Pkt.).`
      );
    }

    const req: RewardRequest = {
      id: uid(),
      profile_id: profileId,
      milestone_id: milestone.id,
      reward_title: milestone.title,
      points_cost: milestone.points_required,
      reward_gaming_minutes: Number(milestone.reward_gaming_minutes) || 0,
      status: 'pending',
      child_note: childNote?.trim() || null,
      parent_comment: null,
      requested_at: new Date().toISOString(),
      reviewed_at: null
    };
    state.rewardRequests.unshift(req);
    saveDemoState(state);
    return req;
  },

  reviewRewardRequest(
    requestId: string,
    decision: 'approve' | 'reject',
    comment: string | null,
    runDate: string
  ): RewardRequest {
    const state = loadDemoState(runDate);
    const req = state.rewardRequests.find((r) => r.id === requestId);
    if (!req) throw new Error('Prämien-Anfrage nicht gefunden');
    if (req.status !== 'pending') throw new Error('Prämien-Anfrage wurde bereits bearbeitet');

    const nowIso = new Date().toISOString();
    req.reviewed_at = nowIso;
    req.parent_comment = comment?.trim() || null;

    if (decision === 'approve') {
      const profile = state.profiles.find((p) => p.id === req.profile_id);
      if (!profile) throw new Error('Profil nicht gefunden');
      if (profile.savings_points_balance < req.points_cost) {
        throw new Error('Kontostand reicht nicht mehr aus.');
      }
      profile.savings_points_balance -= req.points_cost;
      profile.gaming_minutes_balance += req.reward_gaming_minutes;
      req.status = 'approved';

      const reason =
        req.reward_gaming_minutes > 0
          ? `Prämie eingelöst: ${req.reward_title} (+${req.reward_gaming_minutes} Min. Spielzeit)`
          : `Prämie eingelöst: ${req.reward_title}`;
      state.ledger.unshift({
        id: uid(),
        profile_id: profile.id,
        entry_type: 'milestone_redeem',
        gaming_minutes_delta: req.reward_gaming_minutes,
        savings_points_delta: -req.points_cost,
        reason,
        related_task_run_id: null,
        created_by: 'parent',
        created_at: nowIso
      });
    } else {
      req.status = 'rejected';
    }

    saveDemoState(state);
    return req;
  },

  cancelRewardRequest(requestId: string, runDate: string): RewardRequest {
    const state = loadDemoState(runDate);
    const req = state.rewardRequests.find((r) => r.id === requestId);
    if (!req) throw new Error('Prämien-Anfrage nicht gefunden');
    if (req.status !== 'pending') throw new Error('Nur offene Anfragen können zurückgezogen werden');
    req.status = 'cancelled';
    req.reviewed_at = new Date().toISOString();
    saveDemoState(state);
    return req;
  },

  upsertTask(input: TaskInput, runDate: string): Task {
    const state = loadDemoState(runDate);
    const isPoolOrFlexible = input.profile_id === null || input.due_weekdays.length === 0;
    const normalizedInterval = isPoolOrFlexible
      ? 1
      : Math.max(1, Math.floor(Number(input.interval_weeks) || 1));
    const normalizedAnchor = (input.anchor_date || '').trim() || getIsoWeekMondayIso(runDate);
    let task: Task;
    if (input.id) {
      const existing = state.tasks.find((t) => t.id === input.id);
      if (!existing) throw new Error('Aufgabe nicht gefunden');
      Object.assign(existing, {
        profile_id: input.profile_id,
        title: input.title,
        description: input.description ?? null,
        category: input.category,
        approval_mode: input.approval_mode,
        due_weekdays: input.due_weekdays,
        interval_weeks: normalizedInterval,
        anchor_date: normalizedAnchor,
        reward_gaming_minutes: input.reward_gaming_minutes,
        reward_savings_points: input.reward_savings_points,
        penalty_points: input.penalty_points,
        is_mandatory: input.is_mandatory,
        is_active: input.is_active ?? true
      });
      task = existing;
      state.subtasks = state.subtasks.filter((s) => s.task_id !== task.id);
    } else {
      task = {
        id: uid(),
        profile_id: input.profile_id,
        title: input.title,
        description: input.description ?? null,
        category: input.category,
        approval_mode: input.approval_mode,
        due_weekdays: input.due_weekdays,
        interval_weeks: normalizedInterval,
        anchor_date: normalizedAnchor,
        reward_gaming_minutes: input.reward_gaming_minutes,
        reward_savings_points: input.reward_savings_points,
        penalty_points: input.penalty_points,
        is_mandatory: input.is_mandatory,
        is_active: input.is_active ?? true,
        sort_order: state.tasks.length + 1
      };
      state.tasks.push(task);
    }

    input.subtasks.forEach((st, idx) => {
      state.subtasks.push({
        id: st.id || uid(),
        task_id: task.id,
        title: st.title,
        sort_order: idx + 1
      });
    });

    ensureRunsInState(state, runDate);
    saveDemoState(state);
    return task;
  },

  deleteTask(taskId: string, runDate: string): void {
    const state = loadDemoState(runDate);
    state.tasks = state.tasks.filter((t) => t.id !== taskId);
    state.subtasks = state.subtasks.filter((s) => s.task_id !== taskId);
    state.taskRuns = state.taskRuns.filter((r) => r.task_id !== taskId);
    saveDemoState(state);
  },

  upsertMilestone(input: MilestoneInput, runDate: string): RewardMilestone {
    const state = loadDemoState(runDate);
    if (input.id) {
      const m = state.milestones.find((item) => item.id === input.id);
      if (!m) throw new Error('Meilenstein nicht gefunden');
      Object.assign(m, {
        profile_id: input.profile_id ?? null,
        title: input.title,
        description: input.description ?? null,
        points_required: input.points_required,
        reward_gaming_minutes: Math.max(0, Number(input.reward_gaming_minutes) || 0),
        sort_order: input.sort_order,
        is_active: input.is_active ?? true
      });
      saveDemoState(state);
      return m;
    }
    const created: RewardMilestone = {
      id: uid(),
      profile_id: input.profile_id ?? null,
      title: input.title,
      description: input.description ?? null,
      points_required: input.points_required,
      reward_gaming_minutes: Math.max(0, Number(input.reward_gaming_minutes) || 0),
      sort_order: input.sort_order,
      is_active: input.is_active ?? true
    };
    state.milestones.push(created);
    saveDemoState(state);
    return created;
  },

  deleteMilestone(id: string, runDate: string): void {
    const state = loadDemoState(runDate);
    state.milestones = state.milestones.filter((m) => m.id !== id);
    saveDemoState(state);
  },

  upsertEscalationRule(input: EscalationRuleInput, runDate: string): EscalationRule {
    const state = loadDemoState(runDate);
    if (input.id) {
      const r = state.escalationRules.find((item) => item.id === input.id);
      if (!r) throw new Error('Eskalationsregel nicht gefunden');
      Object.assign(r, {
        ...input,
        profile_id: input.profile_id ?? null
      });
      saveDemoState(state);
      return r;
    }
    const created: EscalationRule = {
      id: uid(),
      profile_id: input.profile_id ?? null,
      label: input.label,
      affected_target: input.affected_target,
      threshold_points: input.threshold_points,
      blocks_gaming: input.blocks_gaming,
      lock_template: input.lock_template,
      unlock_template: input.unlock_template,
      sort_order: input.sort_order,
      is_active: input.is_active ?? true
    };
    state.escalationRules.push(created);
    saveDemoState(state);
    return created;
  },

  deleteEscalationRule(id: string, runDate: string): void {
    const state = loadDemoState(runDate);
    state.escalationRules = state.escalationRules.filter((r) => r.id !== id);
    saveDemoState(state);
  },

  saveTeamSettings(
    weeklyGoalPoints: number,
    weeklyGoalReward: string,
    householdNote: string,
    runDate: string
  ): AppSettingsMap {
    const state = loadDemoState(runDate);
    state.settings.weekly_team_goal_points = Math.max(10, Math.round(weeklyGoalPoints));
    state.settings.weekly_team_goal_reward = weeklyGoalReward.trim();
    state.settings.household_note = householdNote.trim();
    saveDemoState(state);
    return state.settings;
  },

  resetDemo(runDate: string): void {
    localStorage.removeItem(STORAGE_KEY);
    loadDemoState(runDate);
  }
};
