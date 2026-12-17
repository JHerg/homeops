import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, LayoutDashboard, Moon, RefreshCw, Shield, Sun, User } from 'lucide-react';
import {
  buildTasksWithRunsForProfile,
  getLocalIsoDate,
  homeopsDb
} from './lib/homeops-db';
import type {
  DashboardData,
  EscalationRuleInput,
  MilestoneInput,
  Profile,
  RewardMilestone,
  TaskInput
} from './types/homeops';
import { ChildView } from './components/ChildView';
import { ParentAdminView } from './components/ParentAdminView';
import { PriorityStrip } from './components/PriorityStrip';
import { OverviewModes, type OverviewMode } from './components/OverviewModes';

const NIGHT_STORAGE_KEY = 'homeops_night_mode';

export default function App() {
  // 'overview' | 'admin' | profile.slug (z. B. 'helene', 'jacob', 'mama', 'papa')
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [overviewMode, setOverviewMode] = useState<OverviewMode>('focus');
  const [nightMode, setNightMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(NIGHT_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyTaskRunId, setBusyTaskRunId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (nightMode) {
      document.documentElement.setAttribute('data-theme', 'night');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    try {
      localStorage.setItem(NIGHT_STORAGE_KEY, nightMode ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }, [nightMode]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await homeopsDb.fetchDashboard(getLocalIsoDate());
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fehler beim Laden der Daten.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function showNotice(msg: string) {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 3400);
  }

  async function handleToggleSubtask(taskRunId: string, subtaskId: string) {
    setBusyTaskRunId(taskRunId);
    try {
      const updated = await homeopsDb.toggleSubtask(taskRunId, subtaskId);
      await loadData();
      if (updated.status === 'pending_approval') {
        showNotice('Alle Unterpunkte erledigt – zur Eltern-Freigabe eingereicht.');
      } else if (updated.status === 'approved') {
        showNotice('Aufgabe erledigt – Punkte direkt gutgeschrieben & fürs Wochenziel gewertet.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fehler beim Speichern');
    } finally {
      setBusyTaskRunId(null);
    }
  }

  async function handleCompleteAllSubtasks(
    taskRunId: string,
    remainingSubtaskIds: string[],
    taskTitle: string,
    approvalMode: 'parent_approval' | 'trust_auto'
  ) {
    setBusyTaskRunId(taskRunId);
    try {
      await homeopsDb.completeAllSubtasks(taskRunId, remainingSubtaskIds);
      await loadData();
      showNotice(
        approvalMode === 'trust_auto'
          ? `„${taskTitle}“ abgeschlossen & direkt gutgeschrieben.`
          : `„${taskTitle}“ zur Eltern-Freigabe eingereicht.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Aufgabe konnte nicht eingereicht werden');
    } finally {
      setBusyTaskRunId(null);
    }
  }

  async function handleClaimPoolTask(
    taskId: string,
    profileId: string,
    taskTitle: string,
    memberName: string
  ) {
    try {
      await homeopsDb.claimPoolTask(taskId, profileId);
      await loadData();
      showNotice(`Bonus-Aufgabe „${taskTitle}“ für ${memberName} übernommen.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bonus-Aufgabe konnte nicht übernommen werden');
    }
  }

  async function handleReleasePoolTask(taskRunId: string, taskTitle: string) {
    setBusyTaskRunId(taskRunId);
    try {
      await homeopsDb.releasePoolTask(taskRunId);
      await loadData();
      showNotice(`„${taskTitle}“ wurde zurück in die Bonus-Börse gelegt (ohne Punktabzug).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bonus-Aufgabe konnte nicht zurückgegeben werden');
    } finally {
      setBusyTaskRunId(null);
    }
  }

  async function handleStartOrPauseGaming(profileId: string, startedAt: string | null, pausedSeconds: number) {
    try {
      await homeopsDb.updateGamingSession(profileId, startedAt, pausedSeconds);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Timer-Fehler');
    }
  }

  async function handleFinishGaming(profileId: string, usedMinutes: number) {
    try {
      await homeopsDb.finishGamingSession(profileId, usedMinutes);
      await loadData();
      showNotice(`${usedMinutes} Spielminuten sauber abgebucht.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Spielzeit konnte nicht abgebucht werden');
    }
  }

  async function handleRequestReward(profile: Profile, milestone: RewardMilestone) {
    try {
      await homeopsDb.requestReward(profile.id, milestone.id);
      await loadData();
      showNotice(
        `Prämien-Anfrage „${milestone.title}“ (${milestone.points_required} Pkt.) für ${profile.display_name} gesendet – wartet auf Eltern-Freigabe.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Prämien-Anfrage fehlgeschlagen');
    }
  }

  async function handleReviewRewardRequest(requestId: string, decision: 'approve' | 'reject', comment: string) {
    try {
      await homeopsDb.reviewRewardRequest(requestId, decision, comment || null);
      await loadData();
      showNotice(
        decision === 'approve'
          ? 'Prämien-Anfrage freigegeben – Punkte abgebucht und im Kontoverlauf gespeichert.'
          : 'Prämien-Anfrage abgelehnt – Punkte bleiben unverändert.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Prämien-Prüfung fehlgeschlagen');
    }
  }

  async function handleCancelRewardRequest(requestId: string) {
    try {
      await homeopsDb.cancelRewardRequest(requestId);
      await loadData();
      showNotice('Prämien-Anfrage zurückgezogen – Punkte sind wieder frei verfügbar.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Anfrage konnte nicht zurückgezogen werden');
    }
  }

  async function handleReviewTaskRun(taskRunId: string, decision: 'approve' | 'reject', comment: string) {
    try {
      await homeopsDb.reviewTaskRun(taskRunId, decision, comment || null);
      await loadData();
      showNotice(decision === 'approve' ? 'Aufgabe freigegeben & gutgeschrieben.' : 'Aufgabe mit Hinweis zurückgegeben.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Abnahme fehlgeschlagen');
    }
  }

  async function handleAdjustBalance(params: {
    profileId: string;
    gamingDelta: number;
    savingsDelta: number;
    reason: string;
  }) {
    try {
      await homeopsDb.adjustBalance(params);
      await loadData();
      showNotice('Kontokorrektur gespeichert.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kontokorrektur fehlgeschlagen');
    }
  }

  async function handleRedeemMilestone(profile: Profile, milestone: RewardMilestone) {
    try {
      await homeopsDb.redeemMilestone(profile, milestone);
      await loadData();
      showNotice(`Meilenstein „${milestone.title}“ für ${profile.display_name} eingelöst.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Meilenstein konnte nicht eingelöst werden');
    }
  }

  async function handleSaveTask(input: TaskInput) {
    try {
      await homeopsDb.upsertTask(input);
      await loadData();
      showNotice('Aufgabe gespeichert.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Aufgabe konnte nicht gespeichert werden');
    }
  }

  async function handleDeleteTask(taskId: string) {
    try {
      await homeopsDb.deleteTask(taskId);
      await loadData();
      showNotice('Aufgabe gelöscht.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Löschen fehlgeschlagen');
    }
  }

  async function handleSaveMilestone(input: MilestoneInput) {
    try {
      await homeopsDb.upsertMilestone(input);
      await loadData();
      showNotice('Meilenstein gespeichert.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen');
    }
  }

  async function handleDeleteMilestone(id: string) {
    try {
      await homeopsDb.deleteMilestone(id);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Löschen fehlgeschlagen');
    }
  }

  async function handleSaveEscalation(input: EscalationRuleInput) {
    try {
      await homeopsDb.upsertEscalationRule(input);
      await loadData();
      showNotice('Eskalationsstufe gespeichert.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen');
    }
  }

  async function handleDeleteEscalation(id: string) {
    try {
      await homeopsDb.deleteEscalationRule(id);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Löschen fehlgeschlagen');
    }
  }

  async function handleSaveTeamSettings(
    weeklyGoalPoints: number,
    weeklyGoalReward: string,
    householdNote: string
  ) {
    try {
      await homeopsDb.saveTeamSettings(weeklyGoalPoints, weeklyGoalReward, householdNote);
      await loadData();
      showNotice('Familien-Wochenziel & Haushalts-Hinweis gespeichert.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Team-Einstellungen konnten nicht gespeichert werden');
    }
  }

  const selectedProfile =
    activeTab !== 'overview' && activeTab !== 'admin'
      ? (data?.profiles.find((p) => p.slug === activeTab) ?? null)
      : null;

  const pendingRewardCount = (data?.rewardRequests ?? []).filter((r) => r.status === 'pending').length;
  const totalAdminBadgeCount = (data?.pendingApprovals.length ?? 0) + pendingRewardCount;

  const isLiveConfigured = homeopsDb.isLiveSupabase();
  const statusPillClass =
    data?.mode === 'supabase'
      ? 'pill live'
      : isLiveConfigured && error && !data
        ? 'pill danger'
        : 'pill warn';
  const statusPillLabel =
    data?.mode === 'supabase'
      ? 'Supabase Live'
      : isLiveConfigured
        ? error && !data
          ? 'Supabase-Fehler'
          : 'Verbinde...'
        : 'Demo-Modus';

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <h1>{data?.settings.household_name ?? 'HomeOps'}</h1>
            <span className={statusPillClass}>
              {statusPillLabel}
            </span>
          </div>

          <nav className="nav-tabs" aria-label="Hauptnavigation">
            <button
              type="button"
              className={`nav-tab ${activeTab === 'overview' ? 'active' : ''}`}
              onClick={() => setActiveTab('overview')}
            >
              <LayoutDashboard size={15} /> Haushalt
            </button>

            {(data?.profiles ?? []).map((prof) => (
              <button
                key={prof.id}
                type="button"
                className={`nav-tab ${activeTab === prof.slug ? 'active' : ''}`}
                onClick={() => setActiveTab(prof.slug)}
              >
                <User size={15} style={{ color: prof.accent_color }} /> {prof.display_name}
              </button>
            ))}

            <button
              type="button"
              className={`nav-tab ${activeTab === 'admin' ? 'active' : ''}`}
              onClick={() => setActiveTab('admin')}
            >
              <Shield size={15} /> Eltern-Admin
              {totalAdminBadgeCount > 0 && (
                <span className="badge-count">{totalAdminBadgeCount}</span>
              )}
            </button>
          </nav>

          <div className="topbar-actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setNightMode((prev) => !prev)}
              title="Abend-/Nachtmodus umschalten"
            >
              {nightMode ? <Sun size={14} /> : <Moon size={14} />}
              <span>{nightMode ? 'Tag' : 'Abend'}</span>
            </button>
            <a
              className="btn btn-sm"
              href={`${import.meta.env.BASE_URL}kiosk.html`}
              target="_blank"
              rel="noreferrer"
            >
              iPad-Kiosk <ExternalLink size={13} />
            </a>
            <button type="button" className="btn btn-sm" onClick={() => void loadData()} disabled={loading} title="Aktualisieren">
              <RefreshCw size={13} />
            </button>
          </div>
        </div>
      </header>

      <main className="main-container">
        {data && (
          <PriorityStrip
            data={data}
            onJumpToAdmin={() => setActiveTab('admin')}
            onJumpToEscalations={() => {
              setActiveTab('overview');
              setOverviewMode('rewards');
            }}
            onJumpToOverview={() => {
              setActiveTab('overview');
              setOverviewMode('focus');
            }}
          />
        )}

        {error && (
          <div className="alert-box" style={{ marginBottom: 14 }}>
            {error}
          </div>
        )}
        {notice && (
          <div className="card-subtle" style={{ marginBottom: 14, borderColor: '#10b981', color: '#a7f3d0' }}>
            {notice}
          </div>
        )}

        {!data ? (
          error ? (
            <div className="card">
              <div style={{ fontWeight: 700, marginBottom: 6 }}>Verbindung zu Supabase fehlgeschlagen</div>
              <div className="muted" style={{ marginBottom: 12 }}>
                Prüfe bitte die hinterlegte Supabase-URL (`VITE_SUPABASE_URL`) und deine Internetverbindung.
              </div>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => void loadData()} disabled={loading}>
                <RefreshCw size={13} /> Erneut versuchen
              </button>
            </div>
          ) : (
            <div className="card muted">Lade HomeOps Haushalts-Dashboard...</div>
          )
        ) : (
          <>
            {activeTab === 'overview' && (
              <OverviewModes
                data={data}
                mode={overviewMode}
                onModeChange={setOverviewMode}
                onOpenProfile={(slug) => setActiveTab(slug)}
                onClaimPoolTask={handleClaimPoolTask}
                onReleasePoolTask={handleReleasePoolTask}
                onRequestReward={handleRequestReward}
                onCancelRewardRequest={handleCancelRewardRequest}
              />
            )}

            {selectedProfile && (
              <ChildView
                profile={selectedProfile}
                data={data}
                tasksWithRuns={buildTasksWithRunsForProfile(
                  selectedProfile.id,
                  data.tasks,
                  data.subtasks,
                  data.taskRuns,
                  data.runDate
                )}
                busyTaskRunId={busyTaskRunId}
                onToggleSubtask={handleToggleSubtask}
                onCompleteAllSubtasks={handleCompleteAllSubtasks}
                onClaimPoolTask={handleClaimPoolTask}
                onReleasePoolTask={handleReleasePoolTask}
                onStartOrPauseGaming={handleStartOrPauseGaming}
                onFinishGaming={handleFinishGaming}
                onRequestReward={handleRequestReward}
                onCancelRewardRequest={handleCancelRewardRequest}
              />
            )}

            {activeTab === 'admin' && (
              <ParentAdminView
                data={data}
                onReviewTaskRun={handleReviewTaskRun}
                onReviewRewardRequest={handleReviewRewardRequest}
                onAdjustBalance={handleAdjustBalance}
                onRedeemMilestone={handleRedeemMilestone}
                onSaveTask={handleSaveTask}
                onDeleteTask={handleDeleteTask}
                onSaveMilestone={handleSaveMilestone}
                onDeleteMilestone={handleDeleteMilestone}
                onSaveEscalation={handleSaveEscalation}
                onDeleteEscalation={handleDeleteEscalation}
                onSaveTeamSettings={handleSaveTeamSettings}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
