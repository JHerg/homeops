import { useState } from 'react';
import { Award, CheckCircle2, Clock, Flame, Gamepad2, Gift, XCircle } from 'lucide-react';
import type { Profile, RewardMilestone, RewardRequest } from '../types/homeops';
import { getMilestonesForProfile, getReservedPointsForProfile } from '../lib/homeops-db';

interface MilestoneLadderProps {
  profile: Profile;
  milestones: RewardMilestone[];
  rewardRequests?: RewardRequest[];
  /** Kinder-Modus: Prämie ohne PIN anfragen (landet in Eltern-Abnahme-Warteschlange) */
  onRequestReward?: (profile: Profile, milestone: RewardMilestone) => Promise<void>;
  /** Kind zieht eigene noch offene Anfrage zurück */
  onCancelRequest?: (requestId: string) => Promise<void>;
  /** Eltern-Admin-Modus (Tab Konten): Direkte Einlösung durch Eltern */
  onRedeem?: (profile: Profile, milestone: RewardMilestone) => Promise<void>;
}

export function MilestoneLadder({
  profile,
  milestones,
  rewardRequests = [],
  onRequestReward,
  onCancelRequest,
  onRedeem
}: MilestoneLadderProps) {
  const [busyId, setBusyId] = useState<string | null>(null);

  const activeMilestones = getMilestonesForProfile(profile.id, milestones);

  const balance = profile.savings_points_balance;
  const reservedPoints = getReservedPointsForProfile(profile.id, rewardRequests);
  const availablePoints = balance - reservedPoints;

  const profileRequests = rewardRequests.filter((r) => r.profile_id === profile.id);
  const pendingRequests = profileRequests.filter((r) => r.status === 'pending');
  const recentDecided = profileRequests
    .filter((r) => r.status === 'approved' || r.status === 'rejected')
    .slice(0, 3);

  const maxPoints =
    activeMilestones.length > 0
      ? activeMilestones[activeMilestones.length - 1].points_required
      : 100;
  const overallPct = Math.max(0, Math.min(100, Math.round((balance / maxPoints) * 100)));

  async function handleAction(id: string, fn: () => Promise<void>) {
    setBusyId(id);
    try {
      await fn();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="card stack">
      <div className="row-between">
        <div className="row">
          <Award size={18} color="#34d399" />
          <h3 className="card-title">Prämien &amp; Sparpunkte-Leiter</h3>
        </div>
        <span className="pill warn">
          <Flame size={13} /> Streak: {profile.current_streak} (Bestwert: {profile.best_streak})
        </span>
      </div>

      {/* Gesamt-Meilenstein-Skala */}
      <div className="ladder-overview">
        <div className="row-between small" style={{ marginBottom: 6 }}>
          <span className="muted">Gesamtfortschritt auf der Leiter</span>
          <strong className="tabular">
            {balance > 0 ? `+${balance}` : balance} / {maxPoints} Pkt.
          </strong>
        </div>
        <div className="ladder-track">
          <div className="ladder-fill" style={{ width: `${overallPct}%` }} />
          {activeMilestones.map((m) => {
            const pos = Math.min(100, Math.round((m.points_required / maxPoints) * 100));
            const reached = balance >= m.points_required;
            return (
              <span
                key={m.id}
                className={`ladder-marker ${reached ? 'reached' : ''}`}
                style={{ left: `${pos}%` }}
                title={`${m.points_required} Pkt.: ${m.title}`}
              />
            );
          })}
        </div>
        <div className="row-between small muted tabular" style={{ marginTop: 5 }}>
          <span>0</span>
          {activeMilestones.map((m) => (
            <span key={m.id} style={{ color: balance >= m.points_required ? 'var(--emerald)' : undefined }}>
              {m.points_required}
            </span>
          ))}
        </div>
      </div>

      {/* Transparente Reservierungs-Info (Doppel-Verplanungs-Schutz) */}
      {reservedPoints > 0 && (
        <div className="card-subtle row-between small" style={{ borderColor: 'rgba(245, 158, 11, 0.45)' }}>
          <span>
            <strong>{reservedPoints} Pkt.</strong> in {pendingRequests.length} offenen{' '}
            {pendingRequests.length === 1 ? 'Prämien-Anfrage' : 'Prämien-Anfragen'} reserviert
          </span>
          <span className="pill warn tabular">
            Frei verfügbar: {availablePoints > 0 ? `+${availablePoints}` : availablePoints} Pkt.
          </span>
        </div>
      )}

      {/* Offene Prämien-Anfragen dieses Kindes */}
      {pendingRequests.length > 0 && (
        <div className="stack" style={{ gap: 6 }}>
          <div className="small muted" style={{ fontWeight: 600 }}>
            Offene Anfragen (warten auf Eltern-Freigabe)
          </div>
          {pendingRequests.map((req) => (
            <div
              key={req.id}
              className="card-subtle row-between small"
              style={{ borderColor: 'rgba(245, 158, 11, 0.4)' }}
            >
              <div>
                <div className="row" style={{ gap: 6 }}>
                  <Clock size={13} color="#fbbf24" />
                  <strong>{req.reward_title}</strong>
                  <span className="pill warn tabular">-{req.points_cost} Pkt.</span>
                  {req.reward_gaming_minutes > 0 && (
                    <span className="pill live tabular">+{req.reward_gaming_minutes} Min.</span>
                  )}
                </div>
                <div className="muted" style={{ marginTop: 2 }}>
                  Angefragt am{' '}
                  {new Date(req.requested_at).toLocaleString('de-DE', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit'
                  })}{' '}
                  · Punkte werden erst nach Eltern-Freigabe abgebucht
                </div>
              </div>
              {onCancelRequest && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busyId === req.id}
                  onClick={() => void handleAction(req.id, () => onCancelRequest(req.id))}
                >
                  {busyId === req.id ? '...' : 'Zurückziehen'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Prämien-Liste */}
      <div className="stack" style={{ gap: 10 }}>
        {activeMilestones.map((m) => {
          const pct = Math.max(0, Math.min(100, Math.round((balance / m.points_required) * 100)));
          const reachedBalance = balance >= m.points_required;
          const canAffordFree = availablePoints >= m.points_required;
          const blockedByReservation = reachedBalance && !canAffordFree;
          const missing = Math.max(0, m.points_required - availablePoints);
          const mins = Number(m.reward_gaming_minutes) || 0;

          return (
            <div key={m.id} className="card-subtle stack" style={{ gap: 6 }}>
              <div className="row-between">
                <div>
                  <div className="row" style={{ gap: 6 }}>
                    <strong>{m.title}</strong>
                    {m.profile_id === profile.id && (
                      <span className="pill" style={{ borderColor: profile.accent_color }}>
                        Nur {profile.display_name}
                      </span>
                    )}
                    {mins > 0 && (
                      <span className="pill live tabular">
                        <Gamepad2 size={11} /> +{mins} Min.
                      </span>
                    )}
                  </div>
                  {m.description && <div className="small muted">{m.description}</div>}
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <span className={canAffordFree ? 'pill live tabular' : 'pill tabular'}>
                    {m.points_required} Pkt.
                  </span>

                  {onRequestReward && (
                    <button
                      type="button"
                      className={`btn btn-sm ${canAffordFree ? 'btn-primary' : ''}`}
                      disabled={!canAffordFree || busyId === m.id}
                      onClick={() => void handleAction(m.id, () => onRequestReward(profile, m))}
                      title={
                        canAffordFree
                          ? 'Prämie zur Eltern-Freigabe anfragen'
                          : blockedByReservation
                            ? 'Punkte sind bereits durch eine offene Anfrage reserviert'
                            : `Noch ${missing} freie Sparpunkte benötigt`
                      }
                    >
                      <Gift size={13} /> {busyId === m.id ? 'Sende...' : 'Anfragen'}
                    </button>
                  )}

                  {onRedeem && (
                    <button
                      type="button"
                      className="btn btn-sm btn-success"
                      disabled={!canAffordFree || busyId === m.id}
                      onClick={() => void handleAction(m.id, () => onRedeem(profile, m))}
                      title={
                        canAffordFree
                          ? 'Direkt als Eltern einlösen'
                          : blockedByReservation
                            ? 'Punkte sind in einer offenen Anfrage reserviert'
                            : 'Nicht genügend freie Sparpunkte'
                      }
                    >
                      {busyId === m.id ? '...' : 'Direkt einlösen'}
                    </button>
                  )}
                </div>
              </div>

              <div className="progress-bar">
                <div
                  className={`progress-fill ${canAffordFree ? 'done' : ''}`}
                  style={{ width: `${pct}%` }}
                />
              </div>

              <div className="row-between small muted">
                <span>
                  {canAffordFree
                    ? onRequestReward
                      ? 'Verfügbar – jetzt ohne PIN anfragen (Eltern geben frei)'
                      : 'Erreicht – bereit zum Einlösen'
                    : blockedByReservation
                      ? `Punkte aktuell in offener Anfrage reserviert (frei: ${availablePoints} Pkt.)`
                      : `Noch ${missing} Pkt. bis zum Ziel`}
                </span>
                <span className="tabular">{pct}%</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Letzte Entscheidungen der Eltern */}
      {recentDecided.length > 0 && (
        <div className="stack" style={{ gap: 6 }}>
          <div className="small muted" style={{ fontWeight: 600 }}>Letzte Prämien-Entscheidungen</div>
          {recentDecided.map((req) => (
            <div key={req.id} className="card-subtle row-between small">
              <div>
                <div className="row" style={{ gap: 6 }}>
                  {req.status === 'approved' ? (
                    <CheckCircle2 size={13} color="#34d399" />
                  ) : (
                    <XCircle size={13} color="#f87171" />
                  )}
                  <strong>{req.reward_title}</strong>
                  <span className="muted">
                    ({req.status === 'approved' ? `-${req.points_cost} Pkt.` : 'Punkte unverändert'})
                  </span>
                  {req.status === 'approved' && req.reward_gaming_minutes > 0 && (
                    <span className="pill live tabular">+{req.reward_gaming_minutes} Min.</span>
                  )}
                </div>
                {req.parent_comment && (
                  <div className="muted" style={{ marginTop: 2 }}>
                    Eltern-Hinweis: {req.parent_comment}
                  </div>
                )}
              </div>
              <span className={req.status === 'approved' ? 'pill live' : 'pill danger'}>
                {req.status === 'approved' ? 'Freigegeben' : 'Abgelehnt'}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
