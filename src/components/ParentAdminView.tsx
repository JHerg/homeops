import { useState, type FormEvent } from 'react';
import {
  Check,
  Gamepad2,
  Gift,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  Shield,
  Trash2,
  X
} from 'lucide-react';
import type {
  ApprovalMode,
  DashboardData,
  EscalationRuleInput,
  MilestoneInput,
  Profile,
  RewardMilestone,
  Task,
  TaskInput
} from '../types/homeops';
import { EscalationPanel } from './EscalationPanel';
import { MilestoneLadder } from './MilestoneLadder';
import { formatShortGermanDate, getIsoWeekMondayIso } from '../lib/homeops-db';

interface ParentAdminViewProps {
  data: DashboardData;
  onReviewTaskRun: (taskRunId: string, decision: 'approve' | 'reject', comment: string) => Promise<void>;
  onReviewRewardRequest: (requestId: string, decision: 'approve' | 'reject', comment: string) => Promise<void>;
  onAdjustBalance: (params: {
    profileId: string;
    gamingDelta: number;
    savingsDelta: number;
    reason: string;
  }) => Promise<void>;
  onRedeemMilestone: (profile: Profile, milestone: RewardMilestone) => Promise<void>;
  onSaveTask: (input: TaskInput) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onSaveMilestone: (input: MilestoneInput) => Promise<void>;
  onDeleteMilestone: (id: string) => Promise<void>;
  onSaveEscalation: (input: EscalationRuleInput) => Promise<void>;
  onDeleteEscalation: (id: string) => Promise<void>;
  onSaveTeamSettings: (weeklyGoalPoints: number, weeklyGoalReward: string, householdNote: string) => Promise<void>;
}

const WEEKDAYS = [
  { num: 1, label: 'Mo' },
  { num: 2, label: 'Di' },
  { num: 3, label: 'Mi' },
  { num: 4, label: 'Do' },
  { num: 5, label: 'Fr' },
  { num: 6, label: 'Sa' },
  { num: 7, label: 'So' }
];

type AdminTab = 'approvals' | 'accounts' | 'tasks' | 'rules';

export function ParentAdminView({
  data,
  onReviewTaskRun,
  onReviewRewardRequest,
  onAdjustBalance,
  onRedeemMilestone,
  onSaveTask,
  onDeleteTask,
  onSaveMilestone,
  onDeleteMilestone,
  onSaveEscalation,
  onDeleteEscalation,
  onSaveTeamSettings
}: ParentAdminViewProps) {
  const [unlocked, setUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [tab, setTab] = useState<AdminTab>('approvals');

  // Familien-Wochenziel & Haushalts-Fokus
  const [goalPointsInput, setGoalPointsInput] = useState(String(data.settings.weekly_team_goal_points));
  const [goalRewardInput, setGoalRewardInput] = useState(data.settings.weekly_team_goal_reward);
  const [householdNoteInput, setHouseholdNoteInput] = useState(data.settings.household_note);
  const [savingTeamSettings, setSavingTeamSettings] = useState(false);

  // Abnahme-Kommentare & Sperre gegen Doppelklicks
  const [comments, setComments] = useState<Record<string, string>>({});
  const [busyReviewId, setBusyReviewId] = useState<string | null>(null);
  const [rewardComments, setRewardComments] = useState<Record<string, string>>({});
  const [busyRewardId, setBusyRewardId] = useState<string | null>(null);

  // Kontokorrektur-Formular
  const [adjProfileId, setAdjProfileId] = useState(data.profiles[0]?.id ?? '');
  const [adjGaming, setAdjGaming] = useState('0');
  const [adjSavings, setAdjSavings] = useState('0');
  const [adjReason, setAdjReason] = useState('');

  // Aufgaben-Formular (Neu & Bearbeiten; '__pool__' = Bonus-Börse)
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskProfileId, setTaskProfileId] = useState(data.profiles[0]?.id ?? '__pool__');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [taskCategory, setTaskCategory] = useState('Haushalt');
  const [taskMode, setTaskMode] = useState<ApprovalMode>('parent_approval');
  const [taskWeekdays, setTaskWeekdays] = useState<number[]>([1, 2, 3, 4, 5, 6, 7]);
  const [taskIntervalWeeks, setTaskIntervalWeeks] = useState<number>(1);
  const [taskAnchorDate, setTaskAnchorDate] = useState<string>(() => getIsoWeekMondayIso(data.runDate, 0));
  const [taskGaming, setTaskGaming] = useState('15');
  const [taskSavings, setTaskSavings] = useState('4');
  const [taskPenalty, setTaskPenalty] = useState('5');
  const [taskMandatory, setTaskMandatory] = useState(true);
  const [taskSubtasksText, setTaskSubtasksText] = useState('');

  // Prämien-Formular (Neu & Bearbeiten, inkl. Kind-Zuordnung & optionaler Spielminuten-Prämie)
  const [editingMsId, setEditingMsId] = useState<string | null>(null);
  const [msProfileId, setMsProfileId] = useState<string>('__all__');
  const [msTitle, setMsTitle] = useState('');
  const [msDesc, setMsDesc] = useState('');
  const [msPoints, setMsPoints] = useState('25');
  const [msGamingMinutes, setMsGamingMinutes] = useState('0');

  // Eskalations-Formular (Neu & Bearbeiten, inkl. Kind-Zuordnung)
  const [editingEscId, setEditingEscId] = useState<string | null>(null);
  const [escProfileId, setEscProfileId] = useState<string>('__all__');
  const [escLabel, setEscLabel] = useState('');
  const [escTarget, setEscTarget] = useState('');
  const [escThreshold, setEscThreshold] = useState('-15');
  const [escBlocksGaming, setEscBlocksGaming] = useState(false);
  const [escLockTpl, setEscLockTpl] = useState('Family Link / Gemini: Sperre {target} für {name} (Stand: {balance} Pkt.).');
  const [escUnlockTpl, setEscUnlockTpl] = useState('Family Link / Gemini: Entsperre {target} für {name} wieder (Stand: {balance} Pkt.).');

  function handlePinSubmit(e: FormEvent) {
    e.preventDefault();
    if (pinInput.trim() === data.settings.parent_pin) {
      setUnlocked(true);
      setPinError('');
      setPinInput('');
    } else {
      setPinError('Eltern-PIN nicht korrekt.');
    }
  }

  if (!unlocked) {
    return (
      <div className="card stack" style={{ maxWidth: 420, margin: '36px auto' }}>
        <div className="row">
          <KeyRound size={20} color="#38bdf8" />
          <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Eltern-Admin Entsperren</h2>
        </div>
        <p className="muted small" style={{ margin: 0 }}>
          Bitte Eltern-PIN eingeben, um Aufgaben, Prämien-Anfragen und Konten zu verwalten.
        </p>
        <form onSubmit={handlePinSubmit} className="stack">
          <div>
            <label className="label" htmlFor="parent-pin">PIN</label>
            <input
              id="parent-pin"
              className="input"
              type="password"
              inputMode="numeric"
              autoFocus
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="••••"
            />
          </div>
          {pinError && <div className="alert-box small">{pinError}</div>}
          <button type="submit" className="btn btn-primary">Entsperren</button>
        </form>
      </div>
    );
  }

  const profileMap = new Map(data.profiles.map((p) => [p.id, p]));
  const childProfiles = data.profiles.filter((p) => p.role === 'child');
  const taskMap = new Map(data.tasks.map((t) => [t.id, t]));
  const pendingRewardRequests = data.rewardRequests.filter((r) => r.status === 'pending');
  const totalPendingQueue = data.pendingApprovals.length + pendingRewardRequests.length;

  function toggleWeekday(dayNum: number) {
    setTaskWeekdays((prev) =>
      prev.includes(dayNum) ? prev.filter((d) => d !== dayNum) : [...prev, dayNum].sort((a, b) => a - b)
    );
  }

  async function handleAdjustSubmit(e: FormEvent) {
    e.preventDefault();
    const g = Number(adjGaming) || 0;
    const s = Number(adjSavings) || 0;
    if (!adjProfileId || (g === 0 && s === 0) || !adjReason.trim()) return;
    await onAdjustBalance({
      profileId: adjProfileId,
      gamingDelta: g,
      savingsDelta: s,
      reason: adjReason.trim()
    });
    setAdjGaming('0');
    setAdjSavings('0');
    setAdjReason('');
  }

  function startEditTask(task: Task) {
    const subs = data.subtasks
      .filter((s) => s.task_id === task.id)
      .sort((a, b) => a.sort_order - b.sort_order);
    setEditingTaskId(task.id);
    setTaskProfileId(task.profile_id ?? '__pool__');
    setTaskTitle(task.title);
    setTaskDescription(task.description ?? '');
    setTaskCategory(task.category);
    setTaskMode(task.approval_mode);
    setTaskWeekdays([...task.due_weekdays]);
    setTaskIntervalWeeks(Math.max(1, Number(task.interval_weeks) || 1));
    setTaskAnchorDate((task.anchor_date || '').trim() || getIsoWeekMondayIso(data.runDate, 0));
    setTaskGaming(String(task.reward_gaming_minutes));
    setTaskSavings(String(task.reward_savings_points));
    setTaskPenalty(String(task.penalty_points));
    setTaskMandatory(task.is_mandatory);
    setTaskSubtasksText(subs.map((s) => s.title).join('\n'));
  }

  function resetTaskForm() {
    setEditingTaskId(null);
    setTaskTitle('');
    setTaskDescription('');
    setTaskIntervalWeeks(1);
    setTaskAnchorDate(getIsoWeekMondayIso(data.runDate, 0));
    setTaskSubtasksText('');
  }

  async function handleTeamSettingsSubmit(e: FormEvent) {
    e.preventDefault();
    setSavingTeamSettings(true);
    try {
      await onSaveTeamSettings(Number(goalPointsInput) || 120, goalRewardInput, householdNoteInput);
    } finally {
      setSavingTeamSettings(false);
    }
  }

  async function handleReviewAction(runId: string, decision: 'approve' | 'reject') {
    setBusyReviewId(runId);
    try {
      await onReviewTaskRun(runId, decision, comments[runId] ?? '');
      setComments((prev) => {
        const next = { ...prev };
        delete next[runId];
        return next;
      });
    } finally {
      setBusyReviewId(null);
    }
  }

  async function handleRewardReviewAction(requestId: string, decision: 'approve' | 'reject') {
    setBusyRewardId(requestId);
    try {
      await onReviewRewardRequest(requestId, decision, rewardComments[requestId] ?? '');
      setRewardComments((prev) => {
        const next = { ...prev };
        delete next[requestId];
        return next;
      });
    } finally {
      setBusyRewardId(null);
    }
  }

  async function handleTaskSubmit(e: FormEvent) {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const isPool = taskProfileId === '__pool__';
    const lines = taskSubtasksText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const subtasks = (lines.length > 0 ? lines : ['Aufgabe erledigt']).map((title, idx) => ({
      title,
      sort_order: idx + 1
    }));

    await onSaveTask({
      id: editingTaskId ?? undefined,
      profile_id: isPool ? null : taskProfileId,
      title: taskTitle.trim(),
      description: taskDescription.trim() || null,
      category: isPool ? 'Bonus-Börse' : (taskCategory.trim() || 'Haushalt'),
      approval_mode: taskMode,
      due_weekdays: isPool ? [] : taskWeekdays,
      interval_weeks: isPool || taskWeekdays.length === 0 ? 1 : taskIntervalWeeks,
      anchor_date: isPool ? getIsoWeekMondayIso(data.runDate, 0) : (taskAnchorDate || getIsoWeekMondayIso(data.runDate, 0)),
      reward_gaming_minutes: Math.max(0, Number(taskGaming) || 0),
      reward_savings_points: Math.max(0, Number(taskSavings) || 0),
      penalty_points: isPool ? 0 : Math.max(0, Number(taskPenalty) || 0),
      is_mandatory: isPool ? false : taskMandatory,
      subtasks
    });

    resetTaskForm();
  }

  function startEditMilestone(m: RewardMilestone) {
    setEditingMsId(m.id);
    setMsProfileId(m.profile_id ?? '__all__');
    setMsTitle(m.title);
    setMsDesc(m.description ?? '');
    setMsPoints(String(m.points_required));
    setMsGamingMinutes(String(Number(m.reward_gaming_minutes) || 0));
  }

  function resetMilestoneForm() {
    setEditingMsId(null);
    setMsProfileId('__all__');
    setMsTitle('');
    setMsDesc('');
    setMsPoints('25');
    setMsGamingMinutes('0');
  }

  async function handleMilestoneSubmit(e: FormEvent) {
    e.preventDefault();
    const pts = Number(msPoints) || 0;
    const mins = Math.max(0, Number(msGamingMinutes) || 0);
    if (!msTitle.trim() || pts <= 0) return;
    const existing = editingMsId ? data.milestones.find((m) => m.id === editingMsId) : null;
    await onSaveMilestone({
      id: editingMsId ?? undefined,
      profile_id: msProfileId === '__all__' ? null : msProfileId,
      title: msTitle.trim(),
      description: msDesc.trim() || null,
      points_required: pts,
      reward_gaming_minutes: mins,
      sort_order: existing ? existing.sort_order : data.milestones.length + 1
    });
    resetMilestoneForm();
  }

  function startEditEscalation(r: DashboardData['escalationRules'][number]) {
    setEditingEscId(r.id);
    setEscProfileId(r.profile_id ?? '__all__');
    setEscLabel(r.label);
    setEscTarget(r.affected_target);
    setEscThreshold(String(r.threshold_points));
    setEscBlocksGaming(r.blocks_gaming);
    setEscLockTpl(r.lock_template);
    setEscUnlockTpl(r.unlock_template);
  }

  function resetEscalationForm() {
    setEditingEscId(null);
    setEscProfileId('__all__');
    setEscLabel('');
    setEscTarget('');
    setEscThreshold('-15');
    setEscBlocksGaming(false);
    setEscLockTpl('Family Link / Gemini: Sperre {target} für {name} (Stand: {balance} Pkt.).');
    setEscUnlockTpl('Family Link / Gemini: Entsperre {target} für {name} wieder (Stand: {balance} Pkt.).');
  }

  async function handleEscalationSubmit(e: FormEvent) {
    e.preventDefault();
    const threshold = Number(escThreshold);
    if (!escLabel.trim() || !escTarget.trim() || !(threshold < 0)) return;
    const existing = editingEscId ? data.escalationRules.find((r) => r.id === editingEscId) : null;
    await onSaveEscalation({
      id: editingEscId ?? undefined,
      profile_id: escProfileId === '__all__' ? null : escProfileId,
      label: escLabel.trim(),
      affected_target: escTarget.trim(),
      threshold_points: threshold,
      blocks_gaming: escBlocksGaming,
      lock_template: escLockTpl.replaceAll('{target}', escTarget.trim()),
      unlock_template: escUnlockTpl.replaceAll('{target}', escTarget.trim()),
      sort_order: existing ? existing.sort_order : data.escalationRules.length + 1
    });
    resetEscalationForm();
  }

  return (
    <div className="stack">
      <div className="card row-between">
        <div className="row">
          <Shield size={20} color="#38bdf8" />
          <div>
            <h2 style={{ margin: 0, fontSize: '1.15rem' }}>Eltern-Admin</h2>
            <div className="small muted">Abnahmen, Aufgaben, Prämien, Eskalationen & Kontokorrekturen</div>
          </div>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => setUnlocked(false)}>
          <Lock size={14} /> Sperren
        </button>
      </div>

      <div className="nav-tabs">
        <button type="button" className={`nav-tab ${tab === 'approvals' ? 'active' : ''}`} onClick={() => setTab('approvals')}>
          Abnahme-Warteschlange
          {totalPendingQueue > 0 && (
            <span className="badge-count">{totalPendingQueue}</span>
          )}
        </button>
        <button type="button" className={`nav-tab ${tab === 'accounts' ? 'active' : ''}`} onClick={() => setTab('accounts')}>
          Konten & Eskalations-Vorlagen
        </button>
        <button type="button" className={`nav-tab ${tab === 'tasks' ? 'active' : ''}`} onClick={() => setTab('tasks')}>
          Aufgaben & Unterpunkte
        </button>
        <button type="button" className={`nav-tab ${tab === 'rules' ? 'active' : ''}`} onClick={() => setTab('rules')}>
          Prämien & Eskalationsstufen
        </button>
      </div>

      {/* TAB 1: Abnahme-Warteschlange (Aufgaben + Prämien-Anfragen) & Wochenziel */}
      {tab === 'approvals' && (
        <div className="stack">
          <div className="card stack">
            <h3 className="card-title">
              Offene Prämien-Anfragen ({pendingRewardRequests.length})
            </h3>
            {pendingRewardRequests.length === 0 ? (
              <div className="muted">Aktuell warten keine Prämien-Anfragen auf Freigabe.</div>
            ) : (
              <div className="stack">
                {pendingRewardRequests.map((req) => {
                  const prof = profileMap.get(req.profile_id);
                  if (!prof) return null;
                  const canStillCover = prof.savings_points_balance >= req.points_cost;
                  return (
                    <div
                      key={req.id}
                      className="card-subtle stack"
                      style={{ borderColor: 'rgba(52, 211, 153, 0.35)' }}
                    >
                      <div className="row-between">
                        <div>
                          <div className="row" style={{ gap: 8 }}>
                            <Gift size={15} color="#34d399" />
                            <strong>{prof.display_name}: {req.reward_title}</strong>
                            {req.reward_gaming_minutes > 0 && (
                              <span className="pill live tabular">
                                <Gamepad2 size={11} /> +{req.reward_gaming_minutes} Spielmin.
                              </span>
                            )}
                          </div>
                          <div className="small muted" style={{ marginTop: 2 }}>
                            Angefragt am{' '}
                            {new Date(req.requested_at).toLocaleString('de-DE', {
                              day: '2-digit',
                              month: '2-digit',
                              hour: '2-digit',
                              minute: '2-digit'
                            })}{' '}
                            · Buchung bei Freigabe: <strong>-{req.points_cost} Sparpunkte</strong>
                            {req.reward_gaming_minutes > 0
                              ? ` & +${req.reward_gaming_minutes} Min. Spielzeit`
                              : ''}{' '}
                            (Kontostand aktuell: {prof.savings_points_balance} Pkt.)
                          </div>
                        </div>
                        <span className="pill warn">Prämien-Anfrage</span>
                      </div>

                      {!canStillCover && (
                        <div className="alert-box small">
                          Hinweis: Kontostand ({prof.savings_points_balance} Pkt.) reicht aktuell nicht mehr für {req.points_cost} Pkt. aus.
                        </div>
                      )}

                      <div className="row" style={{ gap: 6 }}>
                        {[
                          'Freigegeben – viel Spaß!',
                          'Klappt nach den Hausaufgaben',
                          'Bitte erst am Wochenende einlösen'
                        ].map((tpl) => (
                          <button
                            key={tpl}
                            type="button"
                            className="filter-chip"
                            onClick={() => setRewardComments((prev) => ({ ...prev, [req.id]: tpl }))}
                          >
                            {tpl}
                          </button>
                        ))}
                      </div>

                      <input
                        className="input"
                        placeholder="Optionaler Hinweis für das Kind (bei Freigabe oder Ablehnung)"
                        value={rewardComments[req.id] ?? ''}
                        onChange={(e) => setRewardComments((prev) => ({ ...prev, [req.id]: e.target.value }))}
                      />

                      <div className="row">
                        <button
                          type="button"
                          className="btn btn-success"
                          disabled={busyRewardId === req.id || !canStillCover}
                          onClick={() => void handleRewardReviewAction(req.id, 'approve')}
                        >
                          <Check size={15} />{' '}
                          {busyRewardId === req.id
                            ? 'Buche...'
                            : req.reward_gaming_minutes > 0
                              ? `Freigeben (-${req.points_cost} Pkt. / +${req.reward_gaming_minutes} Min.)`
                              : `Freigeben & -${req.points_cost} Pkt. abbuchen`}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger"
                          disabled={busyRewardId === req.id}
                          onClick={() => void handleRewardReviewAction(req.id, 'reject')}
                        >
                          <X size={15} /> Ablehnen (Punkte bleiben)
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="card stack">
            <h3 className="card-title">Offene Aufgaben-Freigaben ({data.pendingApprovals.length})</h3>
            {data.pendingApprovals.length === 0 ? (
              <div className="muted">Aktuell warten keine Aufgaben auf Abnahme.</div>
            ) : (
              <div className="stack">
                {data.pendingApprovals.map((run) => {
                  const prof = profileMap.get(run.profile_id);
                  const task = taskMap.get(run.task_id);
                  if (!task || !prof) return null;
                  return (
                    <div key={run.id} className="card-subtle stack">
                      <div className="row-between">
                        <div>
                          <strong>{prof.display_name}: {task.title}</strong>
                          <div className="small muted">
                            Datum: {run.run_date} · Belohnung: +{task.reward_gaming_minutes} Min. Spielzeit & +{task.reward_savings_points} Sparpunkte
                          </div>
                        </div>
                        <span className="pill warn">Wartet auf Freigabe</span>
                      </div>

                      <div className="row" style={{ gap: 6 }}>
                        {[
                          'Bitte Arbeitsfläche nochmal nachwischen',
                          'Wäsche liegt noch im Zimmer',
                          'Unterpunkt noch unvollständig'
                        ].map((tpl) => (
                          <button
                            key={tpl}
                            type="button"
                            className="filter-chip"
                            onClick={() => setComments((prev) => ({ ...prev, [run.id]: tpl }))}
                          >
                            {tpl}
                          </button>
                        ))}
                      </div>

                      <input
                        className="input"
                        placeholder="Optionaler Kommentar (bei Ablehnung sichtbar für das Kind)"
                        value={comments[run.id] ?? ''}
                        onChange={(e) => setComments((prev) => ({ ...prev, [run.id]: e.target.value }))}
                      />

                      <div className="row">
                        <button
                          type="button"
                          className="btn btn-success"
                          disabled={busyReviewId === run.id}
                          onClick={() => void handleReviewAction(run.id, 'approve')}
                        >
                          <Check size={15} /> {busyReviewId === run.id ? 'Speichere...' : 'Freigeben & gutschreiben'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger"
                          disabled={busyReviewId === run.id}
                          onClick={() => void handleReviewAction(run.id, 'reject')}
                        >
                          <X size={15} /> Ablehnen
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <form className="card stack" onSubmit={handleTeamSettingsSubmit}>
            <div className="row-between">
              <div>
                <h3 className="card-title">Familien-Wochenziel & Haushalts-Fokus</h3>
                <div className="small muted">Gilt für alle Familienmitglieder – sichtbar in Web-App & iPad-Kiosk</div>
              </div>
            </div>
            <div className="grid-2">
              <div>
                <label className="label" htmlFor="admin-goal-points">Wochenziel (Team-Punkte)</label>
                <input
                  id="admin-goal-points"
                  className="input"
                  type="number"
                  min={10}
                  value={goalPointsInput}
                  onChange={(e) => setGoalPointsInput(e.target.value)}
                />
              </div>
              <div>
                <label className="label" htmlFor="admin-goal-reward">Gemeinsame Wochenziel-Belohnung</label>
                <input
                  id="admin-goal-reward"
                  className="input"
                  value={goalRewardInput}
                  onChange={(e) => setGoalRewardInput(e.target.value)}
                  placeholder="z. B. Gemeinsamer Pizza- & Spieleabend"
                />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="admin-household-note">Haushalts-Fokus / Motivations-Hinweis</label>
              <textarea
                id="admin-household-note"
                className="textarea"
                value={householdNoteInput}
                onChange={(e) => setHouseholdNoteInput(e.target.value)}
                placeholder="z. B. Samstag gemeinsam Bad & Keller – doppelte Punkte in der Bonus-Börse"
              />
            </div>
            <div className="row">
              <button type="submit" className="btn btn-primary" disabled={savingTeamSettings}>
                <Check size={15} /> {savingTeamSettings ? 'Speichere...' : 'Teamziel & Hinweis speichern'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 2: Kontokorrekturen, Meilensteine & Eskalations-Vorlagen */}
      {tab === 'accounts' && (
        <div className="stack">
          <div className="grid-2">
            <form className="card stack" onSubmit={handleAdjustSubmit}>
              <h3 className="card-title">Manuelle Kontokorrektur</h3>
              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="filter-chip"
                  onClick={() => {
                    setAdjGaming('0');
                    setAdjSavings('5');
                    setAdjReason('Extra-Hilfe im Haushalt');
                  }}
                >
                  +5 Pkt. Extra-Hilfe
                </button>
                <button
                  type="button"
                  className="filter-chip"
                  onClick={() => {
                    setAdjGaming('15');
                    setAdjSavings('0');
                    setAdjReason('Spielzeit-Bonus');
                  }}
                >
                  +15 Min. Bonus
                </button>
                <button
                  type="button"
                  className="filter-chip"
                  onClick={() => {
                    setAdjGaming('0');
                    setAdjSavings('-5');
                    setAdjReason('Pflichtaufgabe nicht erledigt');
                  }}
                >
                  -5 Pkt. Verzug
                </button>
              </div>
              <div>
                <label className="label">Kind</label>
                <select className="select" value={adjProfileId} onChange={(e) => setAdjProfileId(e.target.value)}>
                  {data.profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.display_name} ({p.gaming_minutes_balance} Min. / {p.savings_points_balance} Pkt.)
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid-2">
                <div>
                  <label className="label">Spielminuten (+/-)</label>
                  <input className="input" type="number" value={adjGaming} onChange={(e) => setAdjGaming(e.target.value)} />
                </div>
                <div>
                  <label className="label">Sparpunkte (+/-)</label>
                  <input className="input" type="number" value={adjSavings} onChange={(e) => setAdjSavings(e.target.value)} />
                </div>
              </div>
              <div>
                <label className="label">Begründung</label>
                <input
                  className="input"
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  placeholder="z. B. Bonus für Extra-Hilfe oder Abzug wegen Verzug"
                />
              </div>
              <button type="submit" className="btn btn-primary">Buchung ausführen</button>
            </form>

            <div className="card stack">
              <h3 className="card-title">Letzte Kontobewegungen</h3>
              <div className="stack" style={{ gap: 8, maxHeight: 280, overflowY: 'auto' }}>
                {data.ledger.slice(0, 15).map((entry) => {
                  const prof = profileMap.get(entry.profile_id);
                  return (
                    <div key={entry.id} className="card-subtle row-between">
                      <div>
                        <div className="small">
                          <strong>{prof?.display_name ?? '?'}</strong> · {entry.reason}
                        </div>
                        <div className="small muted">
                          {new Date(entry.created_at).toLocaleString('de-DE', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit'
                          })}
                        </div>
                      </div>
                      <div className="small" style={{ textAlign: 'right', fontWeight: 700 }}>
                        {entry.gaming_minutes_delta !== 0 && (
                          <div>{entry.gaming_minutes_delta > 0 ? '+' : ''}{entry.gaming_minutes_delta} Min.</div>
                        )}
                        {entry.savings_points_delta !== 0 && (
                          <div style={{ color: entry.savings_points_delta < 0 ? '#f87171' : '#34d399' }}>
                            {entry.savings_points_delta > 0 ? '+' : ''}{entry.savings_points_delta} Pkt.
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="grid-2">
            {data.profiles.filter((p) => p.role === 'child').map((prof) => (
              <MilestoneLadder
                key={prof.id}
                profile={prof}
                milestones={data.milestones}
                rewardRequests={data.rewardRequests}
                onRedeem={onRedeemMilestone}
              />
            ))}
          </div>

          <div className="grid-2">
            {data.profiles.filter((p) => p.role === 'child').map((prof) => (
              <EscalationPanel
                key={prof.id}
                profile={prof}
                rules={data.escalationRules}
                showAllTemplates={true}
              />
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: Aufgaben & Unterpunkte */}
      {tab === 'tasks' && (
        <div className="grid-2">
          <form className="card stack" onSubmit={handleTaskSubmit}>
            <div className="row-between">
              <h3 className="card-title">
                {editingTaskId ? 'Aufgabe bearbeiten' : 'Neue Aufgabe anlegen'}
              </h3>
              {editingTaskId && (
                <button type="button" className="btn btn-sm" onClick={resetTaskForm}>
                  Abbrechen
                </button>
              )}
            </div>
            <div className="grid-2">
              <div>
                <label className="label">Zuständig (oder Bonus-Börse)</label>
                <select className="select" value={taskProfileId} onChange={(e) => setTaskProfileId(e.target.value)}>
                  <option value="__pool__">Bonus-Börse (Freie Aufgabe für alle)</option>
                  {data.profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.display_name} ({p.role === 'parent' ? 'Eltern' : `${p.age} J.`})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Kategorie</label>
                <input className="input" value={taskCategory} onChange={(e) => setTaskCategory(e.target.value)} />
              </div>
            </div>

            <div>
              <label className="label">Titel</label>
              <input
                className="input"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="z. B. Bad & Handtücher"
              />
            </div>

            <div>
              <label className="label">Kurzbeschreibung (optional)</label>
              <input
                className="input"
                value={taskDescription}
                onChange={(e) => setTaskDescription(e.target.value)}
                placeholder="z. B. Waschbecken, Spiegel und frische Handtücher"
              />
            </div>

            <div>
              <label className="label">Freigabemodus</label>
              <select className="select" value={taskMode} onChange={(e) => setTaskMode(e.target.value as ApprovalMode)}>
                <option value="parent_approval">Eltern-Freigabe (parent_approval)</option>
                <option value="trust_auto">Direkt-Gutschrift (trust_auto)</option>
              </select>
            </div>

            <div>
              <label className="label">Pflicht-Wochentage (leer = flexibel)</label>
              <div className="row" style={{ gap: 6 }}>
                {WEEKDAYS.map((wd) => (
                  <button
                    key={wd.num}
                    type="button"
                    className={`weekday-chip ${taskWeekdays.includes(wd.num) ? 'active' : ''}`}
                    onClick={() => toggleWeekday(wd.num)}
                  >
                    {wd.label}
                  </button>
                ))}
              </div>
            </div>

            {taskProfileId !== '__pool__' && (
              <div className="stack" style={{ gap: 8 }}>
                <div className="grid-2">
                  <div>
                    <label className="label">Wiederholung</label>
                    <select
                      className="select"
                      value={String(taskIntervalWeeks)}
                      onChange={(e) => setTaskIntervalWeeks(Math.max(1, Number(e.target.value) || 1))}
                    >
                      <option value="1">Jede Woche (1)</option>
                      <option value="2">Alle 2 Wochen (14-tägig)</option>
                      <option value="3">Alle 3 Wochen</option>
                      <option value="4">Alle 4 Wochen</option>
                    </select>
                  </div>

                  {taskIntervalWeeks > 1 && (
                    <div>
                      <label className="label">Startwoche / Referenzdatum</label>
                      <input
                        className="input"
                        type="date"
                        value={taskAnchorDate}
                        onChange={(e) => setTaskAnchorDate(e.target.value)}
                      />
                    </div>
                  )}
                </div>

                {taskIntervalWeeks > 1 && (
                  <div className="row" style={{ gap: 6 }}>
                    <span className="small muted">Schnellwahl Startwoche:</span>
                    <button
                      type="button"
                      className="filter-chip"
                      onClick={() => setTaskAnchorDate(getIsoWeekMondayIso(data.runDate, 0))}
                    >
                      Diese Woche (Mo {formatShortGermanDate(getIsoWeekMondayIso(data.runDate, 0))})
                    </button>
                    <button
                      type="button"
                      className="filter-chip"
                      onClick={() => setTaskAnchorDate(getIsoWeekMondayIso(data.runDate, 1))}
                    >
                      Nächste Woche (Mo {formatShortGermanDate(getIsoWeekMondayIso(data.runDate, 1))})
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="stack" style={{ gap: 8 }}>
              <div className="row-between">
                <label className="label" style={{ marginBottom: 0 }}>
                  Belohnung &amp; Verzug (Minuten und/oder Sparpunkte)
                </label>
                <div className="row" style={{ gap: 5 }}>
                  {[
                    { label: 'Nur Punkte (+5P)', g: '0', s: '5' },
                    { label: 'Nur Minuten (+15m)', g: '15', s: '0' },
                    { label: 'Standard (+15m / +4P)', g: '15', s: '4' },
                    { label: 'Groß (+20m / +6P)', g: '20', s: '6' }
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      className="filter-chip"
                      onClick={() => {
                        setTaskGaming(preset.g);
                        setTaskSavings(preset.s);
                      }}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid-3">
                <div>
                  <label className="label">+ Spielminuten</label>
                  <input className="input" type="number" min={0} value={taskGaming} onChange={(e) => setTaskGaming(e.target.value)} />
                </div>
                <div>
                  <label className="label">+ Sparpunkte</label>
                  <input className="input" type="number" min={0} value={taskSavings} onChange={(e) => setTaskSavings(e.target.value)} />
                </div>
                <div>
                  <label className="label">- Strafpunkte</label>
                  <input className="input" type="number" min={0} value={taskPenalty} onChange={(e) => setTaskPenalty(e.target.value)} />
                </div>
              </div>

              <div className="small muted">
                Bei Erledigung:{' '}
                <strong>
                  {(Number(taskGaming) || 0) > 0 ? `+${Number(taskGaming)} Spielminuten` : '0 Spielminuten'}
                </strong>{' '}
                &amp;{' '}
                <strong>
                  {(Number(taskSavings) || 0) > 0 ? `+${Number(taskSavings)} Sparpunkte` : '0 Sparpunkte'}
                </strong>
                {taskProfileId !== '__pool__' && taskMandatory && (Number(taskPenalty) || 0) > 0
                  ? ` · Bei Verzug: -${Number(taskPenalty)} Pkt.`
                  : ''}
              </div>
            </div>

            <label className="row small" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={taskMandatory}
                onChange={(e) => setTaskMandatory(e.target.checked)}
              />
              Pflichtaufgabe (zieht bei Überfälligkeit Strafpunkte ab)
            </label>

            <div>
              <label className="label">Unterpunkte (ein Unterpunkt pro Zeile)</label>
              <textarea
                className="textarea"
                value={taskSubtasksText}
                onChange={(e) => setTaskSubtasksText(e.target.value)}
                placeholder={'Waschbecken abwischen\nHandtücher aufhängen\nBoden frei'}
              />
            </div>

            <button type="submit" className="btn btn-primary">
              {editingTaskId ? <Check size={15} /> : <Plus size={15} />}
              {editingTaskId ? 'Änderungen speichern' : 'Aufgabe speichern'}
            </button>
          </form>

          <div className="card stack">
            <h3 className="card-title">Bestehende Aufgaben & Bonus-Börse ({data.tasks.length})</h3>
            <div className="stack" style={{ gap: 8 }}>
              {data.tasks.map((task) => {
                const prof = task.profile_id ? profileMap.get(task.profile_id) : null;
                const subs = data.subtasks.filter((s) => s.task_id === task.id);
                return (
                  <div key={task.id} className="card-subtle stack" style={{ gap: 6 }}>
                    <div className="row-between">
                      <div>
                        <strong>{prof ? prof.display_name : 'Bonus-Börse'}: {task.title}</strong>
                        <div className="small muted">
                          {task.approval_mode === 'trust_auto' ? 'Direkt' : 'Eltern-Freigabe'} · +{task.reward_gaming_minutes}m / +{task.reward_savings_points}P
                          {task.profile_id !== null && task.interval_weeks > 1
                            ? ` · alle ${task.interval_weeks} Wo. · ab ${formatShortGermanDate(task.anchor_date)}`
                            : ''}
                          {task.penalty_points > 0 ? ` · Strafe -${task.penalty_points}P` : ''}
                        </div>
                      </div>
                      <div className="row" style={{ gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => startEditTask(task)}
                          title="Aufgabe bearbeiten"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={() => onDeleteTask(task.id)}
                          title="Aufgabe löschen"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                    <div className="small muted">
                      Unterpunkte ({subs.length}): {subs.map((s) => s.title).join(' · ')}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Prämien & Eskalationsregeln */}
      {tab === 'rules' && (
        <div className="grid-2">
          <div className="card stack">
            <h3 className="card-title">Prämien &amp; Meilensteine verwalten</h3>
            <div className="small muted">
              Alle aktiven Prämien können von Helene &amp; Jacob direkt angefragt werden (Freigabe erfolgt hier unter <strong>Abnahme-Warteschlange</strong>).
            </div>
            <div className="stack" style={{ gap: 8 }}>
              {data.milestones.map((m) => {
                const scopedProf = m.profile_id ? profileMap.get(m.profile_id) : null;
                return (
                  <div key={m.id} className="card-subtle row-between">
                    <div>
                      <div className="row" style={{ gap: 6 }}>
                        <strong>{m.points_required} Pkt. – {m.title}</strong>
                        <span
                          className="pill"
                          style={scopedProf ? { borderColor: scopedProf.accent_color } : undefined}
                        >
                          {scopedProf ? scopedProf.display_name : 'Alle Kinder'}
                        </span>
                        {(Number(m.reward_gaming_minutes) || 0) > 0 && (
                          <span className="pill live tabular">
                            <Gamepad2 size={11} /> +{m.reward_gaming_minutes} Min.
                          </span>
                        )}
                      </div>
                      {m.description && <div className="small muted">{m.description}</div>}
                    </div>
                    <div className="row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => startEditMilestone(m)}
                        title="Prämie bearbeiten"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => onDeleteMilestone(m.id)}
                        title="Prämie löschen"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <hr className="divider" />
            <form className="stack" onSubmit={handleMilestoneSubmit}>
              <div className="row-between">
                <strong className="small">{editingMsId ? 'Prämie bearbeiten' : 'Neue Prämie anlegen'}</strong>
                {editingMsId && (
                  <button type="button" className="btn btn-sm" onClick={resetMilestoneForm}>
                    Abbrechen
                  </button>
                )}
              </div>
              <div className="row" style={{ gap: 6 }}>
                {[
                  { label: '+15 Min. (10 Pkt.)', title: '+15 Spielminuten', pts: '10', mins: '15', desc: '10 Sparpunkte gegen 15 Extra-Spielminuten' },
                  { label: '+30 Min. (18 Pkt.)', title: '+30 Spielminuten', pts: '18', mins: '30', desc: '18 Sparpunkte gegen 30 Extra-Spielminuten' },
                  { label: 'Wunschessen (35 Pkt.)', title: 'Wunschessen aussuchen', pts: '35', mins: '0', desc: 'Wunschgericht für die Familie bestimmen' }
                ].map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className="filter-chip"
                    onClick={() => {
                      setMsTitle(p.title);
                      setMsPoints(p.pts);
                      setMsGamingMinutes(p.mins);
                      setMsDesc(p.desc);
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="grid-2">
                <div>
                  <label className="label">Prämien-Titel</label>
                  <input
                    className="input"
                    value={msTitle}
                    onChange={(e) => setMsTitle(e.target.value)}
                    placeholder="z. B. Süßigkeiten nach Wahl oder +15 Spielminuten"
                  />
                </div>
                <div>
                  <label className="label">Gilt für</label>
                  <select className="select" value={msProfileId} onChange={(e) => setMsProfileId(e.target.value)}>
                    <option value="__all__">Alle Kinder</option>
                    {childProfiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.display_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid-2">
                <div>
                  <label className="label">Benötigte Sparpunkte</label>
                  <input className="input" type="number" min={1} value={msPoints} onChange={(e) => setMsPoints(e.target.value)} />
                </div>
                <div>
                  <label className="label">+ Spielminuten (0 = Wunsch-/Sach-Prämie)</label>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    value={msGamingMinutes}
                    onChange={(e) => setMsGamingMinutes(e.target.value)}
                  />
                </div>
              </div>
              <input className="input" value={msDesc} onChange={(e) => setMsDesc(e.target.value)} placeholder="Kurze Beschreibung (optional)" />
              <button type="submit" className="btn btn-primary">
                {editingMsId ? <Check size={14} /> : <Plus size={14} />}
                {editingMsId ? 'Prämie aktualisieren' : 'Prämie hinzufügen'}
              </button>
            </form>
          </div>

          <div className="card stack">
            <h3 className="card-title">Eskalationsstufen verwalten</h3>
            <div className="small muted">
              Stufen können global (<strong>Alle Kinder</strong>) oder gezielt nur für <strong>Helene</strong> bzw. <strong>Jacob</strong> gelten.
            </div>
            <div className="stack" style={{ gap: 8 }}>
              {data.escalationRules.map((r) => {
                const scopedProf = r.profile_id ? profileMap.get(r.profile_id) : null;
                return (
                  <div key={r.id} className="card-subtle row-between">
                    <div>
                      <div className="row" style={{ gap: 6 }}>
                        <strong>≤ {r.threshold_points} Pkt. – {r.label}</strong>
                        <span
                          className="pill"
                          style={scopedProf ? { borderColor: scopedProf.accent_color } : undefined}
                        >
                          {scopedProf ? scopedProf.display_name : 'Alle Kinder'}
                        </span>
                      </div>
                      <div className="small muted">
                        Ziel: {r.affected_target} {r.blocks_gaming ? '· Sperrt Konsole/Timer' : ''}
                      </div>
                    </div>
                    <div className="row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => startEditEscalation(r)}
                        title="Eskalationsstufe bearbeiten"
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => onDeleteEscalation(r.id)}
                        title="Eskalationsstufe löschen"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <hr className="divider" />
            <form className="stack" onSubmit={handleEscalationSubmit}>
              <div className="row-between">
                <strong className="small">
                  {editingEscId ? 'Eskalationsstufe bearbeiten' : 'Neue Eskalationsstufe anlegen'}
                </strong>
                {editingEscId && (
                  <button type="button" className="btn btn-sm" onClick={resetEscalationForm}>
                    Abbrechen
                  </button>
                )}
              </div>
              <div>
                <label className="label">Gilt für</label>
                <select className="select" value={escProfileId} onChange={(e) => setEscProfileId(e.target.value)}>
                  <option value="__all__">Alle Kinder</option>
                  {childProfiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.display_name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid-2">
                <div>
                  <label className="label">Bezeichnung</label>
                  <input className="input" value={escLabel} onChange={(e) => setEscLabel(e.target.value)} placeholder="z. B. Stufe 4: YouTube" />
                </div>
                <div>
                  <label className="label">Betroffene App / Gerät</label>
                  <input className="input" value={escTarget} onChange={(e) => setEscTarget(e.target.value)} placeholder="z. B. YouTube" />
                </div>
              </div>
              <div className="grid-2">
                <div>
                  <label className="label">Grenzwert (negativ)</label>
                  <input className="input" type="number" max={-1} value={escThreshold} onChange={(e) => setEscThreshold(e.target.value)} />
                </div>
                <label className="row small" style={{ alignSelf: 'end', paddingBottom: 8 }}>
                  <input type="checkbox" checked={escBlocksGaming} onChange={(e) => setEscBlocksGaming(e.target.checked)} />
                  Sperrt Spielzeit-Timer
                </label>
              </div>
              <div>
                <label className="label">Sperr-Vorlage (Platzhalter: {'{name}'}, {'{balance}'})</label>
                <input className="input" value={escLockTpl} onChange={(e) => setEscLockTpl(e.target.value)} />
              </div>
              <div>
                <label className="label">Entsperr-Vorlage</label>
                <input className="input" value={escUnlockTpl} onChange={(e) => setEscUnlockTpl(e.target.value)} />
              </div>
              <button type="submit" className="btn btn-primary">
                {editingEscId ? <Check size={14} /> : <Plus size={14} />}
                {editingEscId ? 'Eskalationsstufe aktualisieren' : 'Eskalationsstufe hinzufügen'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
