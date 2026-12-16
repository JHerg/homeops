import { Award, Flame } from 'lucide-react';
import type { Profile, RewardMilestone } from '../types/homeops';

interface MilestoneLadderProps {
  profile: Profile;
  milestones: RewardMilestone[];
  onRedeem?: (profile: Profile, milestone: RewardMilestone) => Promise<void>;
}

export function MilestoneLadder({ profile, milestones, onRedeem }: MilestoneLadderProps) {
  const activeMilestones = milestones
    .filter((m) => m.is_active)
    .sort((a, b) => a.points_required - b.points_required);

  const balance = profile.savings_points_balance;
  const maxPoints = activeMilestones.length > 0
    ? activeMilestones[activeMilestones.length - 1].points_required
    : 100;
  const overallPct = Math.max(0, Math.min(100, Math.round((balance / maxPoints) * 100)));

  return (
    <div className="card stack">
      <div className="row-between">
        <div className="row">
          <Award size={18} color="#34d399" />
          <h3 className="card-title">Sparpunkte-Meilensteine</h3>
        </div>
        <span className="pill warn">
          <Flame size={13} /> Streak: {profile.current_streak} (Bestwert: {profile.best_streak})
        </span>
      </div>

      {/* Gesamt-Meilenstein-Skala (0 -> 100 Pkt.) */}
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

      <div className="stack" style={{ gap: 10 }}>
        {activeMilestones.map((m) => {
          const pct = Math.max(0, Math.min(100, Math.round((balance / m.points_required) * 100)));
          const reached = balance >= m.points_required;
          const missing = Math.max(0, m.points_required - balance);

          return (
            <div key={m.id} className="card-subtle stack" style={{ gap: 6 }}>
              <div className="row-between">
                <div>
                  <strong>{m.title}</strong>
                  {m.description && <div className="small muted">{m.description}</div>}
                </div>
                <div className="row">
                  <span className={reached ? 'pill live tabular' : 'pill tabular'}>
                    {m.points_required} Pkt.
                  </span>
                  {onRedeem && reached && (
                    <button
                      type="button"
                      className="btn btn-sm btn-success"
                      onClick={() => onRedeem(profile, m)}
                    >
                      Einlösen
                    </button>
                  )}
                </div>
              </div>

              <div className="progress-bar">
                <div
                  className={`progress-fill ${reached ? 'done' : ''}`}
                  style={{ width: `${pct}%` }}
                />
              </div>

              <div className="row-between small muted">
                <span>{reached ? 'Erreicht – bereit zum Einlösen' : `Noch ${missing} Pkt. bis zum Ziel`}</span>
                <span className="tabular">{pct}%</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
