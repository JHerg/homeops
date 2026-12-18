import { useState } from 'react';
import { Award, CheckCheck, CheckCircle2, Clock, Hand, RotateCcw, ShieldCheck, Sparkles, Trophy, Zap } from 'lucide-react';
import type {
  DashboardData,
  Profile,
  RewardMilestone,
  TaskWithRun
} from '../types/homeops';
import {
  formatIntervalLabel,
  getPoolTasksForToday,
  getProfileRank,
  getWeeklyTeamStats
} from '../lib/homeops-db';
import { GamingTimerCard } from './GamingTimerCard';
import { EscalationPanel } from './EscalationPanel';
import { MilestoneLadder } from './MilestoneLadder';

interface ChildViewProps {
  profile: Profile;
  data: DashboardData;
  tasksWithRuns: TaskWithRun[];
  busyTaskRunId?: string | null;
  onToggleSubtask: (taskRunId: string, subtaskId: string) => Promise<void>;
  onCompleteAllSubtasks: (
    taskRunId: string,
    remainingSubtaskIds: string[],
    taskTitle: string,
    approvalMode: 'parent_approval' | 'trust_auto'
  ) => Promise<void>;
  onClaimPoolTask: (taskId: string, profileId: string, taskTitle: string, memberName: string) => Promise<void>;
  onReleasePoolTask: (taskRunId: string, taskTitle: string) => Promise<void>;
  onStartOrPauseGaming: (profileId: string, startedAt: string | null, pausedSeconds: number) => Promise<void>;
  onFinishGaming: (profileId: string, usedMinutes: number) => Promise<void>;
  onRequestReward: (profile: Profile, milestone: RewardMilestone) => Promise<void>;
  onCancelRewardRequest: (requestId: string) => Promise<void>;
}

type TaskFilter = 'all' | 'open' | 'pending' | 'done';

function getStatusBadge(status: string) {
  switch (status) {
    case 'pending_approval':
      return { text: 'Wartet auf Freigabe', cls: 'pill warn', cardCls: 'pending', fillCls: 'pending' };
    case 'approved':
      return { text: 'Erledigt & gutgeschrieben', cls: 'pill live', cardCls: 'approved', fillCls: 'done' };
    case 'rejected':
      return { text: 'Nachbessern', cls: 'pill danger', cardCls: 'rejected', fillCls: '' };
    case 'in_progress':
      return { text: 'In Arbeit', cls: 'pill', cardCls: '', fillCls: '' };
    default:
      return { text: 'Offen', cls: 'pill', cardCls: '', fillCls: '' };
  }
}

export function ChildView({
  profile,
  data,
  tasksWithRuns,
  busyTaskRunId,
  onToggleSubtask,
  onCompleteAllSubtasks,
  onClaimPoolTask,
  onReleasePoolTask,
  onStartOrPauseGaming,
  onFinishGaming,
  onRequestReward,
  onCancelRewardRequest
}: ChildViewProps) {
  const [filter, setFilter] = useState<TaskFilter>('all');
  const [claimingId, setClaimingId] = useState<string | null>(null);

  const isChild = profile.role === 'child';
  const rank = getProfileRank(profile);
  const teamStats = getWeeklyTeamStats(data);
  const memberWeek = teamStats.members.find((m) => m.profile.id === profile.id);

  const openPoolTasks = getPoolTasksForToday(
    data.tasks,
    data.subtasks,
    data.taskRuns,
    data.runDate
  ).filter((item) => !item.claimedByProfileId);

  const completedTasks = tasksWithRuns.filter((t) => t.run?.status === 'approved').length;
  const pendingTasks = tasksWithRuns.filter((t) => t.run?.status === 'pending_approval').length;
  const openTasks = tasksWithRuns.length - completedTasks - pendingTasks;

  const totalSubtasks = tasksWithRuns.reduce((sum, item) => sum + item.totalCount, 0);
  const doneSubtasks = tasksWithRuns.reduce((sum, item) => sum + item.completedCount, 0);
  const dayProgressPct = totalSubtasks > 0 ? Math.round((doneSubtasks / totalSubtasks) * 100) : 0;

  const remainingGaming = tasksWithRuns
    .filter((i) => i.run?.status !== 'approved')
    .reduce((sum, i) => sum + i.task.reward_gaming_minutes, 0);
  const remainingPoints = tasksWithRuns
    .filter((i) => i.run?.status !== 'approved')
    .reduce((sum, i) => sum + i.task.reward_savings_points, 0);

  const filteredTasks = tasksWithRuns.filter((item) => {
    const status = item.run?.status ?? 'open';
    if (filter === 'open') return status === 'open' || status === 'in_progress' || status === 'rejected';
    if (filter === 'pending') return status === 'pending_approval';
    if (filter === 'done') return status === 'approved';
    return true;
  });

  async function handleClaim(taskId: string, title: string) {
    setClaimingId(taskId);
    try {
      await onClaimPoolTask(taskId, profile.id, title, profile.display_name);
    } finally {
      setClaimingId(null);
    }
  }

  return (
    <div className="stack">
      {/* Profil-Kopf mit Rang, 7-Tage-Konstanz & Tagesfortschritt */}
      <div className="card stack" style={{ borderTop: `3px solid ${profile.accent_color}` }}>
        <div className="row-between">
          <div>
            <div className="row" style={{ gap: 8 }}>
              <h2 style={{ margin: 0, fontSize: '1.38rem', letterSpacing: '-0.02em' }}>
                {profile.display_name}{' '}
                <span className="muted" style={{ fontWeight: 500 }}>
                  ({isChild && profile.age !== null ? `${profile.age}` : 'Eltern'})
                </span>
              </h2>
              <span className="pill live">
                <Award size={12} /> {rank.title} · Lv. {rank.level}
              </span>
            </div>
            <div className="muted small" style={{ marginTop: 2 }}>
              Heute erledigt: {completedTasks} von {tasksWithRuns.length} Aufgaben
              {remainingPoints > 0
                ? ` · Noch möglich: ${isChild && remainingGaming > 0 ? `+${remainingGaming} Min. / ` : ''}+${remainingPoints} Pkt.`
                : ' · Alle heutigen Aufgaben erledigt'}
            </div>
          </div>
          <span className="pill warn">Streak: {profile.current_streak} (Best: {profile.best_streak})</span>
        </div>

        <div className="stack" style={{ gap: 5 }}>
          <div className="row-between small">
            <span className="muted">Tagesfortschritt</span>
            <strong className="tabular">{doneSubtasks}/{totalSubtasks} Unterpunkte ({dayProgressPct}%)</strong>
          </div>
          <div className="progress-bar" style={{ height: 8 }}>
            <div
              className={`progress-fill ${dayProgressPct === 100 ? 'done' : ''}`}
              style={{ width: `${dayProgressPct}%` }}
            />
          </div>
        </div>

        <div className="kpi-grid">
          {isChild ? (
            <div className="kpi-box">
              <div className="kpi-label">Spielminuten</div>
              <div className="kpi-value tabular">{profile.gaming_minutes_balance} Min.</div>
            </div>
          ) : (
            <div className="kpi-box">
              <div className="kpi-label">Wochen-Quote</div>
              <div className="kpi-value tabular">{memberWeek?.completionRatePct ?? 0}%</div>
            </div>
          )}

          <div className="kpi-box">
            <div className="kpi-label">{isChild ? 'Sparpunkte' : 'Haushalts-Punkte'}</div>
            <div className={`kpi-value tabular ${profile.savings_points_balance < 0 ? 'negative' : 'positive'}`}>
              {profile.savings_points_balance > 0 ? '+' : ''}
              {profile.savings_points_balance} Pkt.
            </div>
          </div>

          <div className="kpi-box">
            <div className="kpi-label">Wochen-Beitrag</div>
            <div className="kpi-value tabular">+{memberWeek?.pointsEarnedWeek ?? 0} Pkt.</div>
          </div>
        </div>

        {/* 7-Tage-Konstanz-Kette */}
        {memberWeek && (
          <div className="row-between small" style={{ paddingTop: 4 }}>
            <span className="muted">{rank.hint}</span>
            <div className="consistency-strip">
              {memberWeek.dayStatuses.map((ds) => {
                const stateCls =
                  ds.total === 0
                    ? 'is-empty'
                    : ds.done >= ds.total
                      ? 'is-full'
                      : ds.done > 0
                        ? 'is-partial'
                        : 'is-missed';
                return (
                  <div key={ds.isoDate} className={`consistency-day ${stateCls}`} title={`${ds.label}: ${ds.done}/${ds.total}`}>
                    <span className="consistency-dot" />
                    <span className="consistency-lbl">{ds.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Aktive Eskalationen (nur Kinder) */}
      {isChild && (
        <EscalationPanel profile={profile} rules={data.escalationRules} showAllTemplates={false} />
      )}

      <div className="grid-main-side">
        {/* Heutige Aufgaben + Bonus-Börse */}
        <div className="stack">
          <div className="card stack">
            <div className="row-between">
              <h3 className="card-title">Heutige Haushaltsaufgaben</h3>
              <div className="filter-chips" role="group" aria-label="Aufgaben filtern">
                <button
                  type="button"
                  className={`filter-chip ${filter === 'all' ? 'active' : ''}`}
                  onClick={() => setFilter('all')}
                >
                  Alle ({tasksWithRuns.length})
                </button>
                <button
                  type="button"
                  className={`filter-chip ${filter === 'open' ? 'active' : ''}`}
                  onClick={() => setFilter('open')}
                >
                  Offen ({openTasks})
                </button>
                {isChild && (
                  <button
                    type="button"
                    className={`filter-chip ${filter === 'pending' ? 'active' : ''}`}
                    onClick={() => setFilter('pending')}
                  >
                    Freigabe ({pendingTasks})
                  </button>
                )}
                <button
                  type="button"
                  className={`filter-chip ${filter === 'done' ? 'active' : ''}`}
                  onClick={() => setFilter('done')}
                >
                  Erledigt ({completedTasks})
                </button>
              </div>
            </div>

            {filteredTasks.length === 0 ? (
              <div className="muted">In dieser Ansicht gibt es aktuell keine Aufgaben.</div>
            ) : (
              <div className="stack">
                {filteredTasks.map(({ task, subtasks, run, completedCount, totalCount, progressPercent, isPoolClaim }) => {
                  const status = run?.status ?? 'open';
                  const badge = getStatusBadge(status);
                  const isBusy = Boolean(run && busyTaskRunId === run.id);
                  const locked = !run || status === 'approved' || status === 'overdue_penalized' || isBusy;
                  const remainingIds = run
                    ? subtasks.filter((s) => !run.completed_subtask_ids.includes(s.id)).map((s) => s.id)
                    : [];
                  const effectiveAuto = task.approval_mode === 'trust_auto' || !isChild;

                  return (
                    <div key={task.id} className={`task-item stack ${badge.cardCls}`} style={{ gap: 10 }}>
                      <div className="row-between">
                        <div>
                          <div className="row" style={{ gap: 8 }}>
                            <strong>{task.title}</strong>
                            <span className="pill">{task.category}</span>
                            {isPoolClaim && <span className="pill live">Bonus-Börse</span>}
                            {!isPoolClaim && formatIntervalLabel(task.interval_weeks, 'short') && (
                              <span className="pill">{formatIntervalLabel(task.interval_weeks, 'short')}</span>
                            )}
                          </div>
                          {task.description && (
                            <div className="muted small" style={{ marginTop: 2 }}>{task.description}</div>
                          )}
                        </div>
                        <span className={badge.cls}>{badge.text}</span>
                      </div>

                      <div className="row-between small muted">
                        <span className="row" style={{ gap: 6 }}>
                          {effectiveAuto ? (
                            <>
                              <Zap size={13} color="#34d399" /> Direkt-Gutschrift
                            </>
                          ) : (
                            <>
                              <ShieldCheck size={13} color="#f59e0b" /> Eltern-Freigabe
                            </>
                          )}
                          <span>·</span>
                          <span className="tabular">
                            {isChild && task.reward_gaming_minutes > 0 ? `+${task.reward_gaming_minutes} Min. / ` : ''}
                            +{task.reward_savings_points} Pkt.
                          </span>
                          {isChild && task.is_mandatory && task.penalty_points > 0 && (
                            <>
                              <span>·</span>
                              <span style={{ color: '#fca5a5' }}>Pflicht (-{task.penalty_points} Pkt.)</span>
                            </>
                          )}
                        </span>
                        <span className="tabular">
                          {completedCount}/{totalCount} ({progressPercent}%)
                        </span>
                      </div>

                      <div className="progress-bar">
                        <div className={`progress-fill ${badge.fillCls}`} style={{ width: `${progressPercent}%` }} />
                      </div>

                      {status === 'rejected' && run?.parent_comment && (
                        <div className="alert-box small">
                          <strong>Kommentar der Eltern:</strong> {run.parent_comment}
                        </div>
                      )}

                      {status === 'pending_approval' && (
                        <div className="row small" style={{ color: '#fde68a' }}>
                          <Clock size={14} /> Alle Unterpunkte erledigt – wartet auf Bestätigung im Eltern-Admin.
                        </div>
                      )}

                      {status === 'approved' && (
                        <div className="row small" style={{ color: '#6ee7b7' }}>
                          <CheckCircle2 size={14} /> Belohnung wurde gutgeschrieben & zählt fürs Familien-Wochenziel.
                        </div>
                      )}

                      <div className="stack" style={{ gap: 6 }}>
                        {subtasks.map((sub) => {
                          const checked = Boolean(run?.completed_subtask_ids.includes(sub.id));
                          return (
                            <button
                              key={sub.id}
                              type="button"
                              className={`subtask-btn ${checked ? 'checked' : ''}`}
                              disabled={locked}
                              onClick={() => run && onToggleSubtask(run.id, sub.id)}
                            >
                              <span className="check-icon">{checked ? '✓' : ''}</span>
                              <span className="sub-label">{sub.title}</span>
                            </button>
                          );
                        })}
                      </div>

                      {(() => {
                        const canReleasePool = Boolean(
                          isPoolClaim &&
                            run &&
                            (status === 'open' || status === 'in_progress' || status === 'rejected')
                        );
                        const canCompleteAll = Boolean(
                          run &&
                            remainingIds.length > 0 &&
                            status !== 'approved' &&
                            status !== 'overdue_penalized'
                        );
                        if (!canReleasePool && !canCompleteAll) return null;
                        return (
                          <div
                            className="row"
                            style={{
                              justifyContent: canReleasePool && canCompleteAll ? 'space-between' : canReleasePool ? 'flex-start' : 'flex-end',
                              gap: 8
                            }}
                          >
                            {canReleasePool && run && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={isBusy}
                                onClick={() => void onReleasePoolTask(run.id, task.title)}
                                title="Aufgabe wieder für alle freigeben (ohne Punktabzug)"
                              >
                                <RotateCcw size={13} /> Zurück in Bonus-Börse
                              </button>
                            )}
                            {canCompleteAll && run && (
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                disabled={isBusy}
                                onClick={() =>
                                  onCompleteAllSubtasks(
                                    run.id,
                                    remainingIds,
                                    task.title,
                                    effectiveAuto ? 'trust_auto' : 'parent_approval'
                                  )
                                }
                              >
                                <CheckCheck size={14} />
                                {isBusy
                                  ? 'Speichere...'
                                  : effectiveAuto
                                    ? 'Alle abhaken & direkt gutschreiben'
                                    : 'Alle abhaken & zur Freigabe senden'}
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Direkte Bonus-Börse zum Extra-Punkte-Sammeln */}
          {openPoolTasks.length > 0 && (
            <div className="card stack">
              <div className="row-between">
                <div className="row">
                  <Sparkles size={17} color="#34d399" />
                  <h3 className="card-title">Extra-Punkte holen (Bonus-Börse)</h3>
                </div>
                <span className="small muted">{openPoolTasks.length} frei</span>
              </div>
              <div className="stack" style={{ gap: 8 }}>
                {openPoolTasks.map(({ task, subtasks }) => (
                  <div key={task.id} className="card-subtle row-between">
                    <div>
                      <strong>{task.title}</strong>
                      <div className="small muted">
                        {subtasks.length} Unterpunkte ·{' '}
                        {isChild && task.reward_gaming_minutes > 0 ? `+${task.reward_gaming_minutes} Min. / ` : ''}
                        +{task.reward_savings_points} Pkt.
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={claimingId === task.id}
                      onClick={() => void handleClaim(task.id, task.title)}
                    >
                      <Hand size={13} /> {claimingId === task.id ? 'Übernehme...' : 'Schnappen'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Seitenleiste */}
        <div className="stack">
          {isChild ? (
            <>
              <GamingTimerCard
                profile={profile}
                escalationRules={data.escalationRules}
                onStartOrPause={onStartOrPauseGaming}
                onFinishSession={onFinishGaming}
              />
              <MilestoneLadder
                profile={profile}
                milestones={data.milestones}
                rewardRequests={data.rewardRequests}
                onRequestReward={onRequestReward}
                onCancelRequest={onCancelRewardRequest}
              />
            </>
          ) : (
            <div className="card stack">
              <div className="row-between">
                <div className="row">
                  <Trophy size={18} color="#fbbf24" />
                  <h3 className="card-title">Familien-Wochenziel</h3>
                </div>
                <span className="pill live tabular">{teamStats.goalPercent}%</span>
              </div>
              <div className="small muted">
                Jede erledigte Eltern-Aufgabe zeigt Vorbildwirkung und füllt direkt das gemeinsame Wochenziel.
              </div>
              <div className="progress-bar" style={{ height: 9 }}>
                <div
                  className={`progress-fill ${teamStats.goalPercent >= 100 ? 'done' : ''}`}
                  style={{ width: `${teamStats.goalPercent}%` }}
                />
              </div>
              <div className="row-between small">
                <strong className="tabular">{teamStats.totalPointsWeek} / {teamStats.goalPoints} Pkt.</strong>
                <span className="muted">{teamStats.goalReward}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
