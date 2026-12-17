import { useState } from 'react';
import { Flame, Hand, RotateCcw, Sparkles, Trophy, Users } from 'lucide-react';
import type { DashboardData } from '../types/homeops';
import {
  getPoolTasksForToday,
  getProfileRank,
  getWeeklyTeamStats
} from '../lib/homeops-db';

interface TeamAndPoolPanelProps {
  data: DashboardData;
  onClaimPoolTask: (taskId: string, profileId: string, taskTitle: string, memberName: string) => Promise<void>;
  onReleasePoolTask: (taskRunId: string, taskTitle: string) => Promise<void>;
  onOpenProfile: (slug: string) => void;
}

export function TeamAndPoolPanel({
  data,
  onClaimPoolTask,
  onReleasePoolTask,
  onOpenProfile
}: TeamAndPoolPanelProps) {
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const team = getWeeklyTeamStats(data);
  const poolItems = getPoolTasksForToday(data.tasks, data.subtasks, data.taskRuns, data.runDate);
  const profileMap = new Map(data.profiles.map((p) => [p.id, p]));

  async function handleClaim(taskId: string, profileId: string, taskTitle: string, memberName: string) {
    setBusyTaskId(taskId);
    try {
      await onClaimPoolTask(taskId, profileId, taskTitle, memberName);
    } finally {
      setBusyTaskId(null);
    }
  }

  async function handleRelease(taskId: string, taskRunId: string, taskTitle: string) {
    setBusyTaskId(taskId);
    try {
      await onReleasePoolTask(taskRunId, taskTitle);
    } finally {
      setBusyTaskId(null);
    }
  }

  return (
    <div className="stack">
      {/* 1. Gemeinsames Familien-Wochenziel (Co-op) */}
      <div className="card stack">
        <div className="row-between">
          <div className="row">
            <Trophy size={18} color="#fbbf24" />
            <h3 className="card-title">Familien-Wochenziel</h3>
          </div>
          <span className={team.goalPercent >= 100 ? 'pill live tabular' : 'pill warn tabular'}>
            {team.goalPercent}%
          </span>
        </div>

        <div className="stack" style={{ gap: 6 }}>
          <div className="row-between small">
            <span className="muted">Gemeinsam erreicht (7 Tage)</span>
            <strong className="tabular">
              {team.totalPointsWeek} / {team.goalPoints} Pkt.
            </strong>
          </div>
          <div className="progress-bar" style={{ height: 9 }}>
            <div
              className={`progress-fill ${team.goalPercent >= 100 ? 'done' : ''}`}
              style={{ width: `${team.goalPercent}%` }}
            />
          </div>
          <div className="small" style={{ color: 'var(--text)', fontWeight: 600 }}>
            Ziel-Prämie: {team.goalReward}
          </div>
          {team.remainingPoints > 0 ? (
            <div className="small muted tabular">
              Noch {team.remainingPoints} Haushaltspunkte im Team bis zur gemeinsamen Belohnung.
            </div>
          ) : (
            <div className="small" style={{ color: 'var(--emerald)', fontWeight: 600 }}>
              Wochenziel erreicht – gemeinsame Belohnung freigeschaltet!
            </div>
          )}
        </div>

        {data.settings.household_note && (
          <div className="family-info-row is-note small">
            <div className="family-info-kicker">Haushalts-Fokus</div>
            <div>{data.settings.household_note}</div>
          </div>
        )}
      </div>

      {/* 2. Fairer Familien-Beitrag & 7-Tage-Konstanz (alle Mitglieder) */}
      <div className="card stack">
        <div className="row-between">
          <div className="row">
            <Users size={18} color="#38bdf8" />
            <h3 className="card-title">Team-Konstanz (7 Tage)</h3>
          </div>
          <span className="small muted">Fair nach Quote %</span>
        </div>

        <div className="stack" style={{ gap: 8 }}>
          {team.members
            .slice()
            .sort((a, b) => b.completionRatePct - a.completionRatePct || b.pointsEarnedWeek - a.pointsEarnedWeek)
            .map((m) => {
              const rank = getProfileRank(m.profile);
              return (
                <div
                  key={m.profile.id}
                  className="card-subtle stack"
                  style={{ gap: 6, borderLeft: `3px solid ${m.profile.accent_color}` }}
                >
                  <div className="row-between">
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => onOpenProfile(m.profile.slug)}
                    >
                      <strong>{m.profile.display_name}</strong>
                      <span className="pill" style={{ marginLeft: 6 }}>{rank.title}</span>
                    </button>
                    <div className="row small tabular" style={{ gap: 8 }}>
                      <span style={{ color: '#fbbf24' }}>
                        <Flame size={12} style={{ verticalAlign: 'middle' }} /> {m.profile.current_streak}
                      </span>
                      <strong>{m.completionRatePct}%</strong>
                      <span className="muted">+{m.pointsEarnedWeek} Pkt.</span>
                    </div>
                  </div>

                  {/* 7-Tage-Konstanz-Punkte */}
                  <div className="consistency-strip" aria-label={`7-Tage-Konstanz ${m.profile.display_name}`}>
                    {m.dayStatuses.map((ds) => {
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
              );
            })}
        </div>
      </div>

      {/* 3. Bonus-Börse (Freie Haushaltsaufgaben zum Schnappen) */}
      <div className="card stack">
        <div className="row-between">
          <div className="row">
            <Sparkles size={18} color="#34d399" />
            <h3 className="card-title">Bonus-Börse</h3>
          </div>
          <span className="small muted">Freie Zusatzaufgaben</span>
        </div>

        {poolItems.length === 0 ? (
          <div className="small muted">
            Keine Aufgaben in der Bonus-Börse. Im Eltern-Admin lassen sich jederzeit freie Aufgaben anlegen.
          </div>
        ) : (
          <div className="stack" style={{ gap: 9 }}>
            {poolItems.map(({ task, subtasks, claimedByProfileId, run }) => {
              const claimer = claimedByProfileId ? profileMap.get(claimedByProfileId) : null;
              const isBusy = busyTaskId === task.id;
              const canRelease = Boolean(
                claimer &&
                  run &&
                  (run.status === 'open' || run.status === 'in_progress' || run.status === 'rejected')
              );
              return (
                <div key={task.id} className="card-subtle stack" style={{ gap: 7 }}>
                  <div className="row-between">
                    <div>
                      <strong>{task.title}</strong>
                      <div className="small muted">
                        {subtasks.length} Schritte · +{task.reward_gaming_minutes} Min. / +{task.reward_savings_points} Pkt.
                      </div>
                    </div>
                    {claimer ? (
                      <div className="row" style={{ gap: 6 }}>
                        <span className={run?.status === 'approved' ? 'pill live' : 'pill warn'}>
                          {run?.status === 'approved'
                            ? `Erledigt (${claimer.display_name})`
                            : run?.status === 'pending_approval'
                              ? `Wartet auf Freigabe (${claimer.display_name})`
                              : `Übernommen: ${claimer.display_name}`}
                        </span>
                        {canRelease && run && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={isBusy}
                            onClick={() => void handleRelease(task.id, run.id, task.title)}
                            title="Aufgabe wieder in die Bonus-Börse zurückgeben"
                          >
                            <RotateCcw size={12} /> Zurückgeben
                          </button>
                        )}
                      </div>
                    ) : (
                      <span className="pill live">Frei</span>
                    )}
                  </div>

                  {!claimer && (
                    <div className="row" style={{ gap: 6 }}>
                      <span className="small muted row" style={{ gap: 4 }}>
                        <Hand size={12} /> Übernehmen:
                      </span>
                      {data.profiles.map((prof) => (
                        <button
                          key={prof.id}
                          type="button"
                          className="filter-chip"
                          disabled={isBusy}
                          onClick={() => void handleClaim(task.id, prof.id, task.title, prof.display_name)}
                        >
                          {prof.display_name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
