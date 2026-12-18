export type ProfileRole = 'child' | 'parent';

export type ApprovalMode = 'parent_approval' | 'trust_auto';

export type TaskRunStatus =
  | 'open'
  | 'in_progress'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'overdue_penalized';

export type LedgerEntryType =
  | 'task_reward'
  | 'penalty'
  | 'gaming_spend'
  | 'milestone_redeem'
  | 'manual_adjustment';

export interface Profile {
  id: string;
  slug: string;
  display_name: string;
  role: ProfileRole;
  age: number | null;
  accent_color: string;
  gaming_minutes_balance: number;
  savings_points_balance: number;
  current_streak: number;
  best_streak: number;
  active_gaming_started_at: string | null;
  active_gaming_paused_seconds: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface Subtask {
  id: string;
  task_id: string;
  title: string;
  sort_order: number;
  created_at?: string;
}

export interface Task {
  id: string;
  profile_id: string | null; // null = Bonus-Börse (freier Haushalts-Pool)
  title: string;
  description: string | null;
  category: string;
  approval_mode: ApprovalMode;
  due_weekdays: number[]; // 1 = Mo .. 7 = So; leer = flexibel / Pool
  interval_weeks: number; // 1 = jede Woche, 2 = alle 2 Wochen (14-tägig), ...
  anchor_date: string; // YYYY-MM-DD (Referenzdatum / Startwoche)
  reward_gaming_minutes: number;
  reward_savings_points: number;
  penalty_points: number;
  is_mandatory: boolean;
  is_active: boolean;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
  subtasks?: Subtask[];
}

export interface TaskRun {
  id: string;
  task_id: string;
  profile_id: string;
  run_date: string; // YYYY-MM-DD
  status: TaskRunStatus;
  completed_subtask_ids: string[];
  submitted_at: string | null;
  reviewed_at: string | null;
  parent_comment: string | null;
  reward_granted: boolean;
  penalty_applied: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface TaskWithRun {
  task: Task;
  subtasks: Subtask[];
  run: TaskRun | null;
  isPoolClaim: boolean;
  completedCount: number;
  totalCount: number;
  progressPercent: number;
}

export interface PoolTaskItem {
  task: Task;
  subtasks: Subtask[];
  claimedByProfileId: string | null;
  run: TaskRun | null;
}

export type RewardRequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface RewardMilestone {
  id: string;
  profile_id: string | null; // null = gilt für alle Kinder
  title: string;
  description: string | null;
  points_required: number;
  reward_gaming_minutes: number;
  sort_order: number;
  is_active: boolean;
}

export interface RewardRequest {
  id: string;
  profile_id: string;
  milestone_id: string | null;
  reward_title: string;
  points_cost: number;
  reward_gaming_minutes: number;
  status: RewardRequestStatus;
  child_note: string | null;
  parent_comment: string | null;
  requested_at: string;
  reviewed_at: string | null;
}

export interface EscalationRule {
  id: string;
  profile_id: string | null; // null = gilt für alle Kinder
  label: string;
  affected_target: string;
  threshold_points: number;
  blocks_gaming: boolean;
  lock_template: string;
  unlock_template: string;
  sort_order: number;
  is_active: boolean;
}

export interface PointLedgerEntry {
  id: string;
  profile_id: string;
  entry_type: LedgerEntryType;
  gaming_minutes_delta: number;
  savings_points_delta: number;
  reason: string;
  related_task_run_id: string | null;
  created_by: string;
  created_at: string;
}

export interface AppSettingsMap {
  parent_pin: string;
  household_name: string;
  kiosk_poll_seconds: number;
  weekly_team_goal_points: number;
  weekly_team_goal_reward: string;
  household_note: string;
}

export interface DashboardData {
  mode: 'supabase' | 'demo';
  runDate: string;
  profiles: Profile[];
  tasks: Task[];
  subtasks: Subtask[];
  taskRuns: TaskRun[];
  weeklyRuns: TaskRun[];
  pendingApprovals: TaskRun[];
  milestones: RewardMilestone[];
  rewardRequests: RewardRequest[];
  escalationRules: EscalationRule[];
  ledger: PointLedgerEntry[];
  settings: AppSettingsMap;
}

export interface TaskInput {
  id?: string;
  profile_id: string | null;
  title: string;
  description?: string | null;
  category: string;
  approval_mode: ApprovalMode;
  due_weekdays: number[];
  interval_weeks?: number;
  anchor_date?: string;
  reward_gaming_minutes: number;
  reward_savings_points: number;
  penalty_points: number;
  is_mandatory: boolean;
  is_active?: boolean;
  subtasks: Array<{ id?: string; title: string; sort_order: number }>;
}

export interface MilestoneInput {
  id?: string;
  profile_id?: string | null;
  title: string;
  description?: string | null;
  points_required: number;
  reward_gaming_minutes?: number;
  sort_order: number;
  is_active?: boolean;
}

export interface EscalationRuleInput {
  id?: string;
  profile_id?: string | null;
  label: string;
  affected_target: string;
  threshold_points: number;
  blocks_gaming: boolean;
  lock_template: string;
  unlock_template: string;
  sort_order: number;
  is_active?: boolean;
}

export interface ProfileRankInfo {
  title: string;
  level: number;
  nextTitle: string | null;
  progressPercent: number;
  hint: string;
}

export interface MemberWeeklySummary {
  profile: Profile;
  approvedRuns: number;
  totalRuns: number;
  completionRatePct: number;
  pointsEarnedWeek: number;
  dayStatuses: Array<{ isoDate: string; label: string; done: number; total: number }>;
}

export interface WeeklyTeamStats {
  totalPointsWeek: number;
  goalPoints: number;
  goalReward: string;
  goalPercent: number;
  remainingPoints: number;
  members: MemberWeeklySummary[];
}
