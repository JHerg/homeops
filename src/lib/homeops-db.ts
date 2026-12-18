import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import {
  formatIntervalLabel,
  formatShortGermanDate,
  getIsoWeekDates,
  getIsoWeekMondayIso,
  getIsoWeekdayUtc,
  isTaskDueOnDate,
  shiftIsoDateUtc
} from './task-schedule';
import {
  demoStore,
  getLocalIsoDate,
  getIsoWeekdayFromIsoDate,
  shiftIsoDate
} from './demo-store';
import type {
  AppSettingsMap,
  DashboardData,
  EscalationRule,
  EscalationRuleInput,
  LedgerEntryType,
  MemberWeeklySummary,
  MilestoneInput,
  PointLedgerEntry,
  PoolTaskItem,
  Profile,
  ProfileRankInfo,
  RewardMilestone,
  RewardRequest,
  Subtask,
  Task,
  TaskInput,
  TaskRun,
  TaskWithRun,
  WeeklyTeamStats
} from '../types/homeops';

export {
  formatIntervalLabel,
  formatShortGermanDate,
  getIsoWeekDates,
  getIsoWeekMondayIso,
  getIsoWeekdayFromIsoDate,
  getIsoWeekdayUtc,
  getLocalIsoDate,
  isTaskDueOnDate,
  shiftIsoDate,
  shiftIsoDateUtc
};

// ============================================================================
// Pure Domain & Gamification Helpers (altersgerecht & sachlich)
// ============================================================================

export function getEscalationsForProfile(
  profileId: string,
  rules: EscalationRule[]
): EscalationRule[] {
  return rules
    .filter((r) => r.is_active && (r.profile_id === null || r.profile_id === profileId))
    .sort((a, b) => b.threshold_points - a.threshold_points);
}

export function getMilestonesForProfile(
  profileId: string,
  milestones: RewardMilestone[]
): RewardMilestone[] {
  return milestones
    .filter((m) => m.is_active && (m.profile_id === null || m.profile_id === profileId))
    .sort((a, b) => a.points_required - b.points_required);
}

export function getActiveEscalations(
  savingsBalance: number,
  rules: EscalationRule[],
  profileId?: string
): EscalationRule[] {
  return rules
    .filter(
      (r) =>
        r.is_active &&
        (!profileId || r.profile_id === null || r.profile_id === profileId) &&
        savingsBalance <= r.threshold_points
    )
    .sort((a, b) => a.threshold_points - b.threshold_points);
}

export function isGamingBlockedByEscalation(
  savingsBalance: number,
  rules: EscalationRule[],
  profileId?: string
): EscalationRule | null {
  const active = getActiveEscalations(savingsBalance, rules, profileId);
  return active.find((r) => r.blocks_gaming) ?? null;
}

export function renderEscalationTemplate(
  template: string,
  profile: Pick<Profile, 'display_name' | 'savings_points_balance'>
): string {
  return template
    .replaceAll('{name}', profile.display_name)
    .replaceAll('{balance}', String(profile.savings_points_balance));
}

export function getReservedPointsForProfile(
  profileId: string,
  rewardRequests: RewardRequest[]
): number {
  return rewardRequests
    .filter((r) => r.profile_id === profileId && r.status === 'pending')
    .reduce((sum, r) => sum + r.points_cost, 0);
}

export function getAvailableSavingsPoints(
  profile: Pick<Profile, 'id' | 'savings_points_balance'>,
  rewardRequests: RewardRequest[]
): number {
  return profile.savings_points_balance - getReservedPointsForProfile(profile.id, rewardRequests);
}

export function getProfileRank(profile: Profile): ProfileRankInfo {
  const score = Math.max(0, profile.savings_points_balance) + profile.best_streak * 5 + profile.current_streak * 4;
  if (score >= 120) {
    return {
      title: 'Team-MVP',
      level: 4,
      nextTitle: null,
      progressPercent: 100,
      hint: 'Höchste Zuverlässigkeitsstufe erreicht'
    };
  }
  if (score >= 70) {
    return {
      title: 'Haushalts-Profi',
      level: 3,
      nextTitle: 'Team-MVP',
      progressPercent: Math.round(((score - 70) / 50) * 100),
      hint: `Noch ${120 - score} Aktivitätspunkte bis Team-MVP`
    };
  }
  if (score >= 30) {
    return {
      title: 'Zuverlässig',
      level: 2,
      nextTitle: 'Haushalts-Profi',
      progressPercent: Math.round(((score - 30) / 40) * 100),
      hint: `Noch ${70 - score} Aktivitätspunkte bis Haushalts-Profi`
    };
  }
  return {
    title: 'Starter',
    level: 1,
    nextTitle: 'Zuverlässig',
    progressPercent: Math.round((score / 30) * 100),
    hint: `Noch ${Math.max(1, 30 - score)} Aktivitätspunkte bis Zuverlässig`
  };
}

export function buildTasksWithRunsForProfile(
  profileId: string,
  tasks: Task[],
  subtasks: Subtask[],
  taskRuns: TaskRun[],
  runDate: string
): TaskWithRun[] {
  const taskMap = new Map(tasks.map((t) => [t.id, t]));
  const runsForDate = taskRuns.filter((r) => r.run_date === runDate);
  const runByTask = new Map<string, TaskRun>();
  for (const run of runsForDate) {
    runByTask.set(run.task_id, run);
  }

  // 1. Regulär zugewiesene Tagesaufgaben dieses Familienmitglieds
  //    Falls für heute bereits ein task_run existiert (z. B. schon abgehakt), bleibt dieser sichtbar!
  const assignedTasks = tasks
    .filter(
      (t) =>
        t.profile_id === profileId &&
        t.is_active &&
        (runByTask.has(t.id) || isTaskDueOnDate(t, runDate))
    )
    .sort((a, b) => a.sort_order - b.sort_order);

  // 2. Heute aus der Bonus-Börse geschnappte Aufgaben dieses Mitglieds
  const claimedPoolTasks = runsForDate
    .filter((r) => r.profile_id === profileId)
    .map((r) => taskMap.get(r.task_id))
    .filter((t): t is Task => Boolean(t && t.profile_id === null && t.is_active));

  const combined = [...assignedTasks, ...claimedPoolTasks];

  return combined.map((task) => {
    const taskSubtasks = subtasks
      .filter((s) => s.task_id === task.id)
      .sort((a, b) => a.sort_order - b.sort_order);
    const run = runByTask.get(task.id) ?? null;
    const completedSet = new Set(run?.completed_subtask_ids ?? []);
    const completedCount = taskSubtasks.filter((s) => completedSet.has(s.id)).length;
    const totalCount = taskSubtasks.length;
    const progressPercent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

    return {
      task,
      subtasks: taskSubtasks,
      run,
      isPoolClaim: task.profile_id === null,
      completedCount,
      totalCount,
      progressPercent
    };
  });
}

export function getPoolTasksForToday(
  tasks: Task[],
  subtasks: Subtask[],
  taskRuns: TaskRun[],
  runDate: string
): PoolTaskItem[] {
  const runsToday = new Map<string, TaskRun>();
  for (const run of taskRuns) {
    if (run.run_date === runDate) {
      runsToday.set(run.task_id, run);
    }
  }

  return tasks
    .filter((t) => t.is_active && t.profile_id === null)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((task) => {
      const run = runsToday.get(task.id) ?? null;
      return {
        task,
        subtasks: subtasks
          .filter((s) => s.task_id === task.id)
          .sort((a, b) => a.sort_order - b.sort_order),
        claimedByProfileId: run?.profile_id ?? null,
        run
      };
    });
}

const SHORT_DAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

export function getWeeklyTeamStats(data: DashboardData): WeeklyTeamStats {
  const taskMap = new Map(data.tasks.map((t) => [t.id, t]));
  const last7Dates: Array<{ isoDate: string; label: string }> = [];
  for (let offset = -6; offset <= 0; offset++) {
    const iso = shiftIsoDate(data.runDate, offset);
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    last7Dates.push({ isoDate: iso, label: SHORT_DAYS[dt.getDay()] });
  }

  let totalPointsWeek = 0;

  const members: MemberWeeklySummary[] = data.profiles.map((profile) => {
    const pRuns = data.weeklyRuns.filter((r) => r.profile_id === profile.id);
    const approvedRuns = pRuns.filter((r) => r.status === 'approved');
    const totalRuns = pRuns.length;
    const completionRatePct = totalRuns > 0 ? Math.round((approvedRuns.length / totalRuns) * 100) : 0;

    let pointsEarnedWeek = 0;
    for (const run of approvedRuns) {
      const t = taskMap.get(run.task_id);
      if (t) {
        pointsEarnedWeek += t.reward_savings_points;
      }
    }
    totalPointsWeek += pointsEarnedWeek;

    const dayStatuses = last7Dates.map(({ isoDate, label }) => {
      const dayRuns = pRuns.filter((r) => r.run_date === isoDate);
      const done = dayRuns.filter((r) => r.status === 'approved').length;
      return { isoDate, label, done, total: dayRuns.length };
    });

    return {
      profile,
      approvedRuns: approvedRuns.length,
      totalRuns,
      completionRatePct,
      pointsEarnedWeek,
      dayStatuses
    };
  });

  const goalPoints = Math.max(10, data.settings.weekly_team_goal_points || 120);
  const goalPercent = Math.min(100, Math.round((totalPointsWeek / goalPoints) * 100));

  return {
    totalPointsWeek,
    goalPoints,
    goalReward: data.settings.weekly_team_goal_reward,
    goalPercent,
    remainingPoints: Math.max(0, goalPoints - totalPointsWeek),
    members
  };
}

function parseSettings(rows: Array<{ key: string; value: string }> | null): AppSettingsMap {
  const map = new Map<string, string>();
  for (const row of rows ?? []) {
    map.set(row.key, row.value);
  }
  return {
    parent_pin: map.get('parent_pin') || (import.meta.env.VITE_DEFAULT_PARENT_PIN as string | undefined) || '1234',
    household_name: map.get('household_name') || 'HomeOps',
    kiosk_poll_seconds: Number(map.get('kiosk_poll_seconds') ?? '120') || 120,
    weekly_team_goal_points: Number(map.get('weekly_team_goal_points') ?? '120') || 120,
    weekly_team_goal_reward:
      map.get('weekly_team_goal_reward') || 'Gemeinsamer Pizza- & Spieleabend am Wochenende',
    household_note:
      map.get('household_note') ??
      map.get('family_note') ??
      'Alle ziehen mit: Bonus-Börse-Aufgaben bringen Extra-Punkte & pushen das Familien-Wochenziel!'
  };
}

// ============================================================================
// HomeOps Database Client (Supabase + Demo-Fallback)
// ============================================================================

export const homeopsDb = {
  isLiveSupabase(): boolean {
    return isSupabaseConfigured;
  },

  async fetchDashboard(runDate = getLocalIsoDate()): Promise<DashboardData> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return demoStore.getDashboard(runDate);
    }

    const ensureRes = await supabase.rpc('ensure_daily_task_runs', { p_run_date: runDate });
    if (ensureRes.error) {
      throw new Error(
        `Supabase nicht erreichbar (${ensureRes.error.message}). Bitte VITE_SUPABASE_URL und Netzwerkverbindung prüfen.`
      );
    }
    await supabase.rpc('apply_overdue_penalties', { p_before_date: runDate });

    const weekStart = shiftIsoDate(runDate, -6);

    const [
      profilesRes,
      tasksRes,
      subtasksRes,
      weeklyRunsRes,
      pendingRes,
      milestonesRes,
      rewardReqRes,
      escalationsRes,
      ledgerRes,
      settingsRes
    ] = await Promise.all([
      supabase.from('profiles').select('*').order('sort_order', { ascending: true }),
      supabase.from('tasks').select('*').order('sort_order', { ascending: true }),
      supabase.from('subtasks').select('*').order('sort_order', { ascending: true }),
      supabase.from('task_runs').select('*').gte('run_date', weekStart).lte('run_date', runDate),
      supabase.from('task_runs').select('*').eq('status', 'pending_approval').order('submitted_at', { ascending: true }),
      supabase.from('reward_milestones').select('*').order('points_required', { ascending: true }),
      supabase.from('reward_requests').select('*').order('requested_at', { ascending: false }).limit(60),
      supabase.from('escalation_rules').select('*').order('threshold_points', { ascending: false }),
      supabase.from('point_ledger').select('*').order('created_at', { ascending: false }).limit(50),
      supabase.from('app_settings').select('key, value')
    ]);

    const firstError =
      profilesRes.error ||
      tasksRes.error ||
      subtasksRes.error ||
      weeklyRunsRes.error ||
      pendingRes.error ||
      milestonesRes.error ||
      escalationsRes.error ||
      ledgerRes.error ||
      settingsRes.error;

    if (firstError) {
      throw new Error(`Supabase-Abfrage fehlgeschlagen: ${firstError.message}`);
    }

    const weeklyRuns = (weeklyRunsRes.data ?? []) as TaskRun[];
    const profiles: Profile[] = ((profilesRes.data ?? []) as Array<Profile & { role?: string }>).map((p) => ({
      ...p,
      role: p.role === 'parent' ? 'parent' : 'child'
    }));
    const tasks: Task[] = ((tasksRes.data ?? []) as Array<Task & { interval_weeks?: number | null; anchor_date?: string | null }>).map((t) => ({
      ...t,
      interval_weeks: Math.max(1, Math.floor(Number(t.interval_weeks) || 1)),
      anchor_date: (t.anchor_date || '').trim() || runDate
    }));
    const milestones: RewardMilestone[] = ((milestonesRes.data ?? []) as Array<RewardMilestone & { reward_gaming_minutes?: number; profile_id?: string | null }>).map((m) => ({
      ...m,
      profile_id: m.profile_id ?? null,
      reward_gaming_minutes: Number(m.reward_gaming_minutes) || 0
    }));
    const escalationRules: EscalationRule[] = ((escalationsRes.data ?? []) as Array<EscalationRule & { profile_id?: string | null }>).map((r) => ({
      ...r,
      profile_id: r.profile_id ?? null
    }));
    const rewardRequests: RewardRequest[] = rewardReqRes.error
      ? []
      : ((rewardReqRes.data ?? []) as RewardRequest[]);

    return {
      mode: 'supabase',
      runDate,
      profiles,
      tasks,
      subtasks: (subtasksRes.data ?? []) as Subtask[],
      taskRuns: weeklyRuns.filter((r) => r.run_date === runDate),
      weeklyRuns,
      pendingApprovals: (pendingRes.data ?? []) as TaskRun[],
      milestones,
      rewardRequests,
      escalationRules,
      ledger: (ledgerRes.data ?? []) as PointLedgerEntry[],
      settings: parseSettings(settingsRes.data as Array<{ key: string; value: string }> | null)
    };
  },

  async claimPoolTask(
    taskId: string,
    profileId: string,
    runDate = getLocalIsoDate()
  ): Promise<TaskRun> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return demoStore.claimPoolTask(taskId, profileId, runDate);
    }

    const { data, error } = await supabase.rpc('claim_pool_task', {
      p_task_id: taskId,
      p_profile_id: profileId,
      p_run_date: runDate
    });
    if (error) {
      throw new Error(`Bonus-Aufgabe konnte nicht übernommen werden: ${error.message}`);
    }
    return data as TaskRun;
  },

  async releasePoolTask(taskRunId: string, runDate = getLocalIsoDate()): Promise<boolean> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return demoStore.releasePoolTask(taskRunId, runDate);
    }

    const { data, error } = await supabase.rpc('release_pool_task', {
      p_task_run_id: taskRunId
    });
    if (error) {
      // Fallback falls Migration 20260106000000 noch nicht eingespielt wurde
      if (error.code === 'PGRST202' || error.code === '42883') {
        const { error: delErr } = await supabase
          .from('task_runs')
          .delete()
          .eq('id', taskRunId)
          .in('status', ['open', 'in_progress', 'rejected'])
          .eq('reward_granted', false);
        if (delErr) {
          throw new Error(`Bonus-Aufgabe konnte nicht zurückgegeben werden: ${delErr.message}`);
        }
        return true;
      }
      throw new Error(`Bonus-Aufgabe konnte nicht zurückgegeben werden: ${error.message}`);
    }
    return Boolean(data);
  },

  async toggleSubtask(taskRunId: string, subtaskId: string, runDate = getLocalIsoDate()): Promise<TaskRun> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return demoStore.toggleSubtask(taskRunId, subtaskId, runDate);
    }

    const { data, error } = await supabase.rpc('toggle_subtask_and_evaluate', {
      p_task_run_id: taskRunId,
      p_subtask_id: subtaskId
    });
    if (error) throw new Error(`Unterpunkt konnte nicht gespeichert werden: ${error.message}`);
    return data as TaskRun;
  },

  async completeAllSubtasks(
    taskRunId: string,
    remainingSubtaskIds: string[],
    runDate = getLocalIsoDate()
  ): Promise<TaskRun | null> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return demoStore.completeAllSubtasks(taskRunId, runDate);
    }

    let lastResult: TaskRun | null = null;
    for (const subId of remainingSubtaskIds) {
      const { data, error } = await supabase.rpc('toggle_subtask_and_evaluate', {
        p_task_run_id: taskRunId,
        p_subtask_id: subId
      });
      if (error) {
        throw new Error(`Aufgabe konnte nicht abgeschlossen werden: ${error.message}`);
      }
      lastResult = data as TaskRun;
    }
    return lastResult;
  },

  async reviewTaskRun(
    taskRunId: string,
    decision: 'approve' | 'reject',
    comment: string | null = null,
    runDate = getLocalIsoDate()
  ): Promise<TaskRun> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return demoStore.reviewTaskRun(taskRunId, decision, comment, runDate);
    }

    const { data, error } = await supabase.rpc('review_task_run', {
      p_task_run_id: taskRunId,
      p_decision: decision,
      p_comment: comment
    });
    if (error) throw new Error(`Abnahme fehlgeschlagen: ${error.message}`);
    return data as TaskRun;
  },

  async adjustBalance(params: {
    profileId: string;
    gamingDelta: number;
    savingsDelta: number;
    reason: string;
    entryType?: LedgerEntryType;
    createdBy?: string;
    runDate?: string;
  }): Promise<Profile> {
    const {
      profileId,
      gamingDelta,
      savingsDelta,
      reason,
      entryType = 'manual_adjustment',
      createdBy = 'parent',
      runDate = getLocalIsoDate()
    } = params;

    const supabase = getSupabaseClient();
    if (!supabase) {
      return demoStore.adjustBalance(profileId, gamingDelta, savingsDelta, reason, entryType, createdBy, runDate);
    }

    const { data, error } = await supabase.rpc('adjust_profile_balance', {
      p_profile_id: profileId,
      p_gaming_delta: gamingDelta,
      p_savings_delta: savingsDelta,
      p_reason: reason,
      p_entry_type: entryType,
      p_created_by: createdBy
    });
    if (error) throw new Error(`Kontokorrektur fehlgeschlagen: ${error.message}`);
    return data as Profile;
  },

  async redeemMilestone(
    profile: Profile,
    milestone: RewardMilestone,
    runDate = getLocalIsoDate()
  ): Promise<Profile> {
    if (profile.savings_points_balance < milestone.points_required) {
      throw new Error('Nicht genügend Sparpunkte für diese Prämie.');
    }
    const mins = Number(milestone.reward_gaming_minutes) || 0;
    const reason =
      mins > 0
        ? `Prämie eingelöst: ${milestone.title} (+${mins} Min. Spielzeit)`
        : `Prämie eingelöst: ${milestone.title}`;
    return this.adjustBalance({
      profileId: profile.id,
      gamingDelta: mins,
      savingsDelta: -milestone.points_required,
      reason,
      entryType: 'milestone_redeem',
      createdBy: 'parent',
      runDate
    });
  },

  async requestReward(
    profileId: string,
    milestoneId: string,
    childNote: string | null = null,
    runDate = getLocalIsoDate()
  ): Promise<RewardRequest> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return demoStore.requestReward(profileId, milestoneId, childNote, runDate);
    }

    const { data, error } = await supabase.rpc('request_reward_redemption', {
      p_profile_id: profileId,
      p_milestone_id: milestoneId,
      p_child_note: childNote
    });
    if (error) {
      throw new Error(`Prämien-Anfrage fehlgeschlagen: ${error.message}`);
    }
    return data as RewardRequest;
  },

  async reviewRewardRequest(
    requestId: string,
    decision: 'approve' | 'reject',
    comment: string | null = null,
    runDate = getLocalIsoDate()
  ): Promise<RewardRequest> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return demoStore.reviewRewardRequest(requestId, decision, comment, runDate);
    }

    const { data, error } = await supabase.rpc('review_reward_request', {
      p_request_id: requestId,
      p_decision: decision,
      p_comment: comment
    });
    if (error) {
      throw new Error(`Prämien-Prüfung fehlgeschlagen: ${error.message}`);
    }
    return data as RewardRequest;
  },

  async cancelRewardRequest(requestId: string, runDate = getLocalIsoDate()): Promise<RewardRequest> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return demoStore.cancelRewardRequest(requestId, runDate);
    }

    const { data, error } = await supabase.rpc('cancel_reward_request', {
      p_request_id: requestId
    });
    if (error) {
      throw new Error(`Prämien-Anfrage konnte nicht zurückgezogen werden: ${error.message}`);
    }
    return data as RewardRequest;
  },

  async updateGamingSession(
    profileId: string,
    startedAt: string | null,
    pausedSeconds: number,
    runDate = getLocalIsoDate()
  ): Promise<Profile> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return demoStore.updateGamingSession(profileId, startedAt, pausedSeconds, runDate);
    }

    const { data, error } = await supabase
      .from('profiles')
      .update({
        active_gaming_started_at: startedAt,
        active_gaming_paused_seconds: Math.max(0, Math.floor(pausedSeconds))
      })
      .eq('id', profileId)
      .select('*')
      .single();

    if (error) throw new Error(`Spielzeit-Status konnte nicht aktualisiert werden: ${error.message}`);
    return data as Profile;
  },

  async finishGamingSession(
    profileId: string,
    usedMinutes: number | null = null,
    runDate = getLocalIsoDate()
  ): Promise<Profile> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return demoStore.finishGamingSession(profileId, usedMinutes, runDate);
    }

    const { data, error } = await supabase.rpc('finish_gaming_session', {
      p_profile_id: profileId,
      p_used_minutes: usedMinutes
    });

    if (error) {
      // Fallback falls Migration 20260104000000 noch nicht eingespielt wurde
      if (error.code === 'PGRST202' || error.code === '42883') {
        await this.updateGamingSession(profileId, null, 0, runDate);
        if (usedMinutes && usedMinutes > 0) {
          return this.adjustBalance({
            profileId,
            gamingDelta: -usedMinutes,
            savingsDelta: 0,
            reason: `Spielzeit genutzt (${usedMinutes} Min.)`,
            entryType: 'gaming_spend',
            createdBy: 'child',
            runDate
          });
        }
        const { data: prof } = await supabase.from('profiles').select('*').eq('id', profileId).single();
        return prof as Profile;
      }
      throw new Error(`Spielzeit konnte nicht abgebucht werden: ${error.message}`);
    }
    return data as Profile;
  },

  async upsertTask(input: TaskInput, runDate = getLocalIsoDate()): Promise<Task> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return demoStore.upsertTask(input, runDate);
    }

    const isPoolOrFlexible = input.profile_id === null || input.due_weekdays.length === 0;
    const normalizedInterval = isPoolOrFlexible
      ? 1
      : Math.max(1, Math.floor(Number(input.interval_weeks) || 1));
    const normalizedAnchor = (input.anchor_date || '').trim() || getIsoWeekMondayIso(runDate);

    const taskPayload = {
      profile_id: input.profile_id,
      title: input.title.trim(),
      description: input.description?.trim() || null,
      category: input.category.trim() || 'Haushalt',
      approval_mode: input.approval_mode,
      due_weekdays: input.due_weekdays,
      interval_weeks: normalizedInterval,
      anchor_date: normalizedAnchor,
      reward_gaming_minutes: input.reward_gaming_minutes,
      reward_savings_points: input.reward_savings_points,
      penalty_points: input.penalty_points,
      is_mandatory: input.is_mandatory,
      is_active: input.is_active ?? true
    };

    let savedTask: Task;
    if (input.id) {
      const { data, error } = await supabase
        .from('tasks')
        .update(taskPayload)
        .eq('id', input.id)
        .select('*')
        .single();
      if (error) throw new Error(`Aufgabe konnte nicht aktualisiert werden: ${error.message}`);
      savedTask = data as Task;
      await supabase.from('subtasks').delete().eq('task_id', savedTask.id);
    } else {
      const { data, error } = await supabase
        .from('tasks')
        .insert(taskPayload)
        .select('*')
        .single();
      if (error) throw new Error(`Aufgabe konnte nicht erstellt werden: ${error.message}`);
      savedTask = data as Task;
    }

    const cleanedSubtasks = input.subtasks
      .map((s, idx) => ({
        task_id: savedTask.id,
        title: s.title.trim(),
        sort_order: idx + 1
      }))
      .filter((s) => s.title.length > 0);

    if (cleanedSubtasks.length > 0) {
      const { error: subError } = await supabase.from('subtasks').insert(cleanedSubtasks);
      if (subError) throw new Error(`Unterpunkte konnten nicht gespeichert werden: ${subError.message}`);
    }

    await supabase.rpc('ensure_daily_task_runs', { p_run_date: runDate });
    return savedTask;
  },

  async deleteTask(taskId: string, runDate = getLocalIsoDate()): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      demoStore.deleteTask(taskId, runDate);
      return;
    }
    const { error } = await supabase.from('tasks').delete().eq('id', taskId);
    if (error) throw new Error(`Aufgabe konnte nicht gelöscht werden: ${error.message}`);
  },

  async upsertMilestone(input: MilestoneInput, runDate = getLocalIsoDate()): Promise<RewardMilestone> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return demoStore.upsertMilestone(input, runDate);
    }
    const payload = {
      profile_id: input.profile_id ?? null,
      title: input.title.trim(),
      description: input.description?.trim() || null,
      points_required: input.points_required,
      reward_gaming_minutes: Math.max(0, Number(input.reward_gaming_minutes) || 0),
      sort_order: input.sort_order,
      is_active: input.is_active ?? true
    };
    const query = input.id
      ? supabase.from('reward_milestones').update(payload).eq('id', input.id).select('*').single()
      : supabase.from('reward_milestones').insert(payload).select('*').single();

    const { data, error } = await query;
    if (error) throw new Error(`Prämie konnte nicht gespeichert werden: ${error.message}`);
    return data as RewardMilestone;
  },

  async deleteMilestone(id: string, runDate = getLocalIsoDate()): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      demoStore.deleteMilestone(id, runDate);
      return;
    }
    const { error } = await supabase.from('reward_milestones').delete().eq('id', id);
    if (error) throw new Error(`Prämie konnte nicht gelöscht werden: ${error.message}`);
  },

  async upsertEscalationRule(
    input: EscalationRuleInput,
    runDate = getLocalIsoDate()
  ): Promise<EscalationRule> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return demoStore.upsertEscalationRule(input, runDate);
    }
    const payload = {
      profile_id: input.profile_id ?? null,
      label: input.label.trim(),
      affected_target: input.affected_target.trim(),
      threshold_points: input.threshold_points,
      blocks_gaming: input.blocks_gaming,
      lock_template: input.lock_template.trim(),
      unlock_template: input.unlock_template.trim(),
      sort_order: input.sort_order,
      is_active: input.is_active ?? true
    };
    const query = input.id
      ? supabase.from('escalation_rules').update(payload).eq('id', input.id).select('*').single()
      : supabase.from('escalation_rules').insert(payload).select('*').single();

    const { data, error } = await query;
    if (error) throw new Error(`Eskalationsstufe konnte nicht gespeichert werden: ${error.message}`);
    return data as EscalationRule;
  },

  async deleteEscalationRule(id: string, runDate = getLocalIsoDate()): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      demoStore.deleteEscalationRule(id, runDate);
      return;
    }
    const { error } = await supabase.from('escalation_rules').delete().eq('id', id);
    if (error) throw new Error(`Eskalationsstufe konnte nicht gelöscht werden: ${error.message}`);
  },

  async saveTeamSettings(
    weeklyGoalPoints: number,
    weeklyGoalReward: string,
    householdNote: string,
    runDate = getLocalIsoDate()
  ): Promise<void> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      demoStore.saveTeamSettings(weeklyGoalPoints, weeklyGoalReward, householdNote, runDate);
      return;
    }

    const { error } = await supabase.from('app_settings').upsert(
      [
        { key: 'weekly_team_goal_points', value: String(Math.max(10, Math.round(weeklyGoalPoints))) },
        { key: 'weekly_team_goal_reward', value: weeklyGoalReward.trim() },
        { key: 'household_note', value: householdNote.trim() }
      ],
      { onConflict: 'key' }
    );
    if (error) {
      throw new Error(`Team-Einstellungen konnten nicht gespeichert werden: ${error.message}`);
    }
  },

  resetDemo(runDate = getLocalIsoDate()): void {
    demoStore.resetDemo(runDate);
  }
};
