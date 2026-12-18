import { useState } from 'react';
import { Award, BookOpen, CalendarDays, CheckCircle2, Clock, Focus, ShieldAlert } from 'lucide-react';
import type { DashboardData, Profile, RewardMilestone } from '../types/homeops';
import {
  buildTasksWithRunsForProfile,
  formatIntervalLabel,
  formatShortGermanDate,
  getActiveEscalations,
  getIsoWeekDates,
  getMilestonesForProfile,
  getProfileRank,
  isTaskDueOnDate
} from '../lib/homeops-db';
import { TeamAndPoolPanel } from './TeamAndPoolPanel';
import { MilestoneLadder } from './MilestoneLadder';
import { EscalationPanel } from './EscalationPanel';
import { RulesView } from './RulesView';

export type OverviewMode = 'focus' | 'week' | 'rewards' | 'rules';

interface OverviewModesProps {
  data: DashboardData;
  mode: OverviewMode;
  onModeChange: (mode: OverviewMode) => void;
  onOpenProfile: (slug: string) => void;
  onClaimPoolTask: (taskId: string, profileId: string, taskTitle: string, memberName: string) => Promise<void>;
  onReleasePoolTask: (taskRunId: string, taskTitle: string) => Promise<void>;
  onRequestReward: (profile: Profile, milestone: RewardMilestone) => Promise<void>;
  onCancelRewardRequest: (requestId: string) => Promise<void>;
}

const WEEKDAYS = [
  { num: 1, short: 'Mo' },
  { num: 2, short: 'Di' },
  { num: 3, short: 'Mi' },
  { num: 4, short: 'Do' },
  { num: 5, short: 'Fr' },
  { num: 6, short: 'Sa' },
  { num: 7, short: 'So' }
];

function getNextMilestoneInfo(profile: Profile, data: DashboardData) {
  const sorted = getMilestonesForProfile(profile.id, data.milestones);
  const next = sorted.find((m) => m.points_required > profile.savings_points_balance) ?? sorted[sorted.length - 1] ?? null;
  if (!next) return null;
  const pct = Math.max(0, Math.min(100, Math.round((profile.savings_points_balance / next.points_required) * 100)));
  const missing = Math.max(0, next.points_required - profile.savings_points_balance);
  return { next, pct, missing };
}

export function OverviewModes({
  data,
  mode,
  onModeChange,
  onOpenProfile,
  onClaimPoolTask,
  onReleasePoolTask,
  onRequestReward,
  onCancelRewardRequest
}: OverviewModesProps) {
  const [weekOffset, setWeekOffset] = useState<0 | 1>(0);
  const weekDates = getIsoWeekDates(data.runDate, weekOffset);
  const weekRangeLabel = `Mo ${formatShortGermanDate(weekDates[0])} – So ${formatShortGermanDate(weekDates[6])}`;
  const childProfiles = data.profiles.filter((p) => p.role === 'child');
  const parentProfiles = data.profiles.filter((p) => p.role === 'parent');

  return (
    <div className="stack">
      {/* Übersichtsmodus-Umschalter */}
      <div className="mode-switcher-bar">
        <div className="mode-pills" role="tablist" aria-label="Übersichtsmodus">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'focus'}
            className={`mode-pill-btn ${mode === 'focus' ? 'active' : ''}`}
            onClick={() => onModeChange('focus')}
          >
            <Focus size={15} /> Tages-Fokus
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'week'}
            className={`mode-pill-btn ${mode === 'week' ? 'active' : ''}`}
            onClick={() => onModeChange('week')}
          >
            <CalendarDays size={15} /> Wochen-Plan (Alle)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'rewards'}
            className={`mode-pill-btn ${mode === 'rewards' ? 'active' : ''}`}
            onClick={() => onModeChange('rewards')}
          >
            <Award size={15} /> Prämien & Eskalationen
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'rules'}
            className={`mode-pill-btn ${mode === 'rules' ? 'active' : ''}`}
            onClick={() => onModeChange('rules')}
          >
            <BookOpen size={15} /> Regeln
          </button>
        </div>

        <span className="muted small">
          {new Date().toLocaleDateString('de-DE', {
            weekday: 'long',
            day: '2-digit',
            month: 'long',
            year: 'numeric'
          })}
        </span>
      </div>

      {/* MODUS 1: TAGES-FOKUS (Kinder + Eltern + Teamziel & Bonus-Börse) */}
      {mode === 'focus' && (
        <div className="grid-main-side">
          <div className="stack">
            {/* Kinder-Karten (Helene & Jacob) */}
            <div className="grid-2">
              {childProfiles.map((prof) => {
                const items = buildTasksWithRunsForProfile(
                  prof.id,
                  data.tasks,
                  data.subtasks,
                  data.taskRuns,
                  data.runDate
                );
                const totalSubtasks = items.reduce((sum, i) => sum + i.totalCount, 0);
                const doneSubtasks = items.reduce((sum, i) => sum + i.completedCount, 0);
                const dayPct = totalSubtasks > 0 ? Math.round((doneSubtasks / totalSubtasks) * 100) : 0;
                const doneTasks = items.filter((i) => i.run?.status === 'approved').length;
                const pendingTasks = items.filter((i) => i.run?.status === 'pending_approval').length;
                const activeEsc = getActiveEscalations(prof.savings_points_balance, data.escalationRules, prof.id);
                const nextMs = getNextMilestoneInfo(prof, data);
                const rank = getProfileRank(prof);

                return (
                  <div
                    key={prof.id}
                    className="card stack profile-overview-card"
                    style={{ borderTop: `3px solid ${prof.accent_color}` }}
                  >
                    <div className="row-between">
                      <div>
                        <div className="row" style={{ gap: 7 }}>
                          <h2 style={{ margin: 0, fontSize: '1.22rem' }}>
                            {prof.display_name}{' '}
                            {prof.age !== null && (
                              <span className="muted small" style={{ fontWeight: 500 }}>({prof.age})</span>
                            )}
                          </h2>
                          <span className="pill">{rank.title}</span>
                        </div>
                        <div className="small muted">
                          {doneTasks}/{items.length} Aufgaben erledigt
                          {pendingTasks > 0 ? ` · ${pendingTasks} wartet auf Freigabe` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => onOpenProfile(prof.slug)}
                      >
                        Öffnen
                      </button>
                    </div>

                    <div className="stack" style={{ gap: 5 }}>
                      <div className="row-between small">
                        <span className="muted">Tagesfortschritt</span>
                        <strong className="tabular">{doneSubtasks}/{totalSubtasks} ({dayPct}%)</strong>
                      </div>
                      <div className="progress-bar">
                        <div
                          className={`progress-fill ${dayPct === 100 ? 'done' : ''}`}
                          style={{ width: `${dayPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="kpi-grid">
                      <div className="kpi-box">
                        <div className="kpi-label">Spielzeit</div>
                        <div className="kpi-value tabular">{prof.gaming_minutes_balance} Min.</div>
                      </div>
                      <div className="kpi-box">
                        <div className="kpi-label">Sparpunkte</div>
                        <div className={`kpi-value tabular ${prof.savings_points_balance < 0 ? 'negative' : 'positive'}`}>
                          {prof.savings_points_balance > 0 ? '+' : ''}
                          {prof.savings_points_balance}
                        </div>
                      </div>
                      <div className="kpi-box">
                        <div className="kpi-label">Streak</div>
                        <div className="kpi-value tabular">{prof.current_streak}x</div>
                      </div>
                    </div>

                    {activeEsc.length > 0 && (
                      <div className="alert-box small row" style={{ gap: 8 }}>
                        <ShieldAlert size={15} />
                        <span>
                          <strong>Aktive Sperre:</strong> {activeEsc.map((e) => e.affected_target).join(', ')}
                        </span>
                      </div>
                    )}

                    <div className="stack" style={{ gap: 7 }}>
                      {items.map(({ task, completedCount, totalCount, progressPercent, run, isPoolClaim }) => {
                        const status = run?.status ?? 'open';
                        return (
                          <div key={task.id} className="card-subtle stack" style={{ gap: 5 }}>
                            <div className="row-between small">
                              <span>
                                <strong>{task.title}</strong>
                                {isPoolClaim && <span className="pill live" style={{ marginLeft: 6 }}>Bonus</span>}
                              </span>
                              <span
                                className={
                                  status === 'approved'
                                    ? 'pill live'
                                    : status === 'pending_approval'
                                      ? 'pill warn'
                                      : status === 'rejected'
                                        ? 'pill danger'
                                        : 'pill'
                                }
                              >
                                {status === 'approved' ? (
                                  <>
                                    <CheckCircle2 size={11} /> Erledigt
                                  </>
                                ) : status === 'pending_approval' ? (
                                  <>
                                    <Clock size={11} /> Freigabe
                                  </>
                                ) : status === 'rejected' ? (
                                  'Nachbessern'
                                ) : (
                                  `${completedCount}/${totalCount}`
                                )}
                              </span>
                            </div>
                            <div className="progress-bar" style={{ height: 5 }}>
                              <div
                                className={`progress-fill ${
                                  status === 'approved'
                                    ? 'done'
                                    : status === 'pending_approval'
                                      ? 'pending'
                                      : ''
                                }`}
                                style={{ width: `${progressPercent}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {nextMs && (
                      <div className="milestone-mini">
                        <div className="row-between small">
                          <span className="muted">Nächstes Ziel: <strong>{nextMs.next.title}</strong></span>
                          <span className="tabular muted">
                            {nextMs.missing > 0 ? `noch ${nextMs.missing} Pkt.` : 'Erreicht'}
                          </span>
                        </div>
                        <div className="progress-bar" style={{ height: 5, marginTop: 5 }}>
                          <div
                            className={`progress-fill ${nextMs.missing === 0 ? 'done' : ''}`}
                            style={{ width: `${nextMs.pct}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Eltern-Haushaltskarten (Mama & Papa – sichtbares Vorbild & Team-Beitrag!) */}
            {parentProfiles.length > 0 && (
              <div className="grid-2">
                {parentProfiles.map((prof) => {
                  const items = buildTasksWithRunsForProfile(
                    prof.id,
                    data.tasks,
                    data.subtasks,
                    data.taskRuns,
                    data.runDate
                  );
                  const totalSubtasks = items.reduce((sum, i) => sum + i.totalCount, 0);
                  const doneSubtasks = items.reduce((sum, i) => sum + i.completedCount, 0);
                  const dayPct = totalSubtasks > 0 ? Math.round((doneSubtasks / totalSubtasks) * 100) : 0;
                  const doneTasks = items.filter((i) => i.run?.status === 'approved').length;
                  const rank = getProfileRank(prof);

                  return (
                    <div
                      key={prof.id}
                      className="card stack"
                      style={{ borderTop: `3px solid ${prof.accent_color}` }}
                    >
                      <div className="row-between">
                        <div>
                          <div className="row" style={{ gap: 7 }}>
                            <h3 className="card-title">{prof.display_name}</h3>
                            <span className="pill">{rank.title}</span>
                          </div>
                          <div className="small muted">
                            {doneTasks}/{items.length} Aufgaben · Streak {prof.current_streak}x · +{prof.savings_points_balance} Team-Pkt.
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onOpenProfile(prof.slug)}
                        >
                          Abhaken
                        </button>
                      </div>

                      <div className="progress-bar" style={{ height: 6 }}>
                        <div
                          className={`progress-fill ${dayPct === 100 ? 'done' : ''}`}
                          style={{ width: `${dayPct}%` }}
                        />
                      </div>

                      <div className="stack" style={{ gap: 6 }}>
                        {items.map(({ task, completedCount, totalCount, run }) => (
                          <div key={task.id} className="card-subtle row-between small">
                            <span>{task.title}</span>
                            <span className={run?.status === 'approved' ? 'pill live' : 'pill'}>
                              {run?.status === 'approved' ? 'Erledigt' : `${completedCount}/${totalCount}`}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <TeamAndPoolPanel
            data={data}
            onClaimPoolTask={onClaimPoolTask}
            onReleasePoolTask={onReleasePoolTask}
            onOpenProfile={onOpenProfile}
          />
        </div>
      )}

      {/* MODUS 2: WOCHEN-PLAN (ALLE FAMILIENMITGLIEDER) */}
      {mode === 'week' && (
        <div className="stack">
          <div className="card row-between" style={{ padding: '10px 14px' }}>
            <div className="row" style={{ gap: 8 }}>
              <div className="filter-chips" role="group" aria-label="Wochenauswahl">
                <button
                  type="button"
                  className={`filter-chip ${weekOffset === 0 ? 'active' : ''}`}
                  onClick={() => setWeekOffset(0)}
                >
                  Diese Woche
                </button>
                <button
                  type="button"
                  className={`filter-chip ${weekOffset === 1 ? 'active' : ''}`}
                  onClick={() => setWeekOffset(1)}
                >
                  Nächste Woche
                </button>
              </div>
            </div>
            <span className="small muted tabular" style={{ fontWeight: 600 }}>
              {weekRangeLabel}
            </span>
          </div>

          {data.profiles.map((prof) => {
            const profTasks = data.tasks.filter((t) => t.profile_id === prof.id && t.is_active);
            const weeklyGamingPotential = weekDates.reduce((acc, dayIso) => {
              const due = profTasks.filter((t) => isTaskDueOnDate(t, dayIso));
              return acc + due.reduce((s, t) => s + t.reward_gaming_minutes, 0);
            }, 0);
            const weeklyPointsPotential = weekDates.reduce((acc, dayIso) => {
              const due = profTasks.filter((t) => isTaskDueOnDate(t, dayIso));
              return acc + due.reduce((s, t) => s + t.reward_savings_points, 0);
            }, 0);

            return (
              <div
                key={prof.id}
                className="card stack"
                style={{ borderTop: `3px solid ${prof.accent_color}` }}
              >
                <div className="row-between">
                  <div>
                    <h3 className="card-title">
                      {prof.display_name} ({prof.role === 'parent' ? 'Eltern' : `${prof.age} J.`}) – Wochen-Plan ({weekRangeLabel})
                    </h3>
                    <div className="small muted">
                      Wochenpotenzial:{' '}
                      {prof.role === 'child' ? `+${weeklyGamingPotential} Min. Spielzeit · ` : ''}
                      +{weeklyPointsPotential} Haushaltspunkte
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onOpenProfile(prof.slug)}
                  >
                    Heute öffnen
                  </button>
                </div>

                <div className="week-grid">
                  {WEEKDAYS.map((wd, idx) => {
                    const dayIso = weekDates[idx];
                    const due = profTasks.filter((t) => isTaskDueOnDate(t, dayIso));
                    const isToday = dayIso === data.runDate;
                    return (
                      <div key={wd.num} className={`week-day-col ${isToday ? 'is-today' : ''}`}>
                        <div className="row-between" style={{ marginBottom: 6 }}>
                          <strong>
                            {wd.short}{' '}
                            <span className="muted small tabular" style={{ fontWeight: 400 }}>
                              {formatShortGermanDate(dayIso)}
                            </span>
                          </strong>
                          {isToday && <span className="pill live">Heute</span>}
                        </div>
                        {due.length === 0 ? (
                          <div className="small muted">Frei</div>
                        ) : (
                          <div className="stack" style={{ gap: 5 }}>
                            {due.map((t) => {
                              const intervalBadge = formatIntervalLabel(t.interval_weeks, 'badge');
                              return (
                                <div key={t.id} className="week-task-chip">
                                  <div className="week-task-name">{t.title}</div>
                                  <div className="week-task-meta">
                                    {t.approval_mode === 'trust_auto' || prof.role === 'parent' ? 'Direkt' : 'Freigabe'} · +{t.reward_savings_points}P
                                    {intervalBadge ? ` · ${intervalBadge}` : ''}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODUS 3: PRÄMIEN & ESKALATIONEN */}
      {mode === 'rewards' && (
        <div className="stack">
          <div className="grid-2">
            {childProfiles.map((prof) => (
              <div key={prof.id} className="stack">
                <div className="card row-between" style={{ borderTop: `3px solid ${prof.accent_color}` }}>
                  <div>
                    <h3 className="card-title">{prof.display_name} ({prof.age})</h3>
                    <div className="small muted">Sparpunkte-Leiter & aktive Konsequenzen</div>
                  </div>
                  <div className="row">
                    <span className="pill tabular">{prof.gaming_minutes_balance} Min.</span>
                    <span className={prof.savings_points_balance < 0 ? 'pill danger tabular' : 'pill live tabular'}>
                      {prof.savings_points_balance > 0 ? '+' : ''}{prof.savings_points_balance} Pkt.
                    </span>
                  </div>
                </div>
                <MilestoneLadder
                  profile={prof}
                  milestones={data.milestones}
                  rewardRequests={data.rewardRequests}
                  onRequestReward={onRequestReward}
                  onCancelRequest={onCancelRewardRequest}
                />
                <EscalationPanel profile={prof} rules={data.escalationRules} showAllTemplates={true} />
              </div>
            ))}
          </div>
        </div>
      )}
      {/* MODUS 4: FAMILIEN-REGELN */}
      {mode === 'rules' && <RulesView data={data} />}
    </div>
  );
}
