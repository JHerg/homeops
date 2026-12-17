import { useEffect, useMemo, useState } from 'react';
import { Gamepad2, Lock, Pause, Play, Square } from 'lucide-react';
import type { EscalationRule, Profile } from '../types/homeops';
import { isGamingBlockedByEscalation } from '../lib/homeops-db';

interface GamingTimerCardProps {
  profile: Profile;
  escalationRules: EscalationRule[];
  onStartOrPause: (profileId: string, startedAt: string | null, pausedSeconds: number) => Promise<void>;
  onFinishSession: (profileId: string, usedMinutes: number) => Promise<void>;
}

function formatSeconds(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function GamingTimerCard({
  profile,
  escalationRules,
  onStartOrPause,
  onFinishSession
}: GamingTimerCardProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [saving, setSaving] = useState(false);

  const blockingRule = useMemo(
    () => isGamingBlockedByEscalation(profile.savings_points_balance, escalationRules, profile.id),
    [profile.id, profile.savings_points_balance, escalationRules]
  );

  const isRunning = Boolean(profile.active_gaming_started_at) && !blockingRule;

  useEffect(() => {
    if (!isRunning) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [isRunning, profile.active_gaming_started_at]);

  const totalAvailableSeconds = Math.max(0, profile.gaming_minutes_balance * 60);
  const runningElapsed = profile.active_gaming_started_at
    ? Math.max(0, Math.floor((nowMs - new Date(profile.active_gaming_started_at).getTime()) / 1000))
    : 0;
  const elapsedSeconds = Math.max(0, profile.active_gaming_paused_seconds) + (isRunning ? runningElapsed : 0);
  const remainingSeconds = Math.max(0, totalAvailableSeconds - elapsedSeconds);
  const bookableMinutes =
    elapsedSeconds > 0
      ? Math.min(profile.gaming_minutes_balance, Math.max(1, Math.ceil(elapsedSeconds / 60)))
      : 0;
  const remainingAfterBooking = Math.max(0, profile.gaming_minutes_balance - bookableMinutes);

  async function handleStart() {
    if (blockingRule || remainingSeconds <= 0) return;
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      setNowMs(Date.now());
      await onStartOrPause(profile.id, nowIso, profile.active_gaming_paused_seconds);
    } finally {
      setSaving(false);
    }
  }

  async function handlePause() {
    setSaving(true);
    try {
      await onStartOrPause(profile.id, null, elapsedSeconds);
    } finally {
      setSaving(false);
    }
  }

  async function handleStopAndBook() {
    setSaving(true);
    try {
      if (bookableMinutes <= 0) {
        await onStartOrPause(profile.id, null, 0);
      } else {
        await onFinishSession(profile.id, bookableMinutes);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="card stack">
      <div className="row-between">
        <div className="row">
          <Gamepad2 size={18} color="#38bdf8" />
          <h3 className="card-title">Spielzeit-Timer</h3>
        </div>
        {blockingRule ? (
          <span className="pill danger">
            <Lock size={12} /> Gesperrt
          </span>
        ) : isRunning ? (
          <span className="pill live">Läuft</span>
        ) : elapsedSeconds > 0 ? (
          <span className="pill warn">Pausiert</span>
        ) : (
          <span className="pill">Bereit</span>
        )}
      </div>

      {blockingRule ? (
        <div className="alert-box">
          <strong>Spielzeit gesperrt ({blockingRule.label})</strong>
          <div className="small" style={{ marginTop: 4 }}>
            Aktueller Sparpunkte-Stand: {profile.savings_points_balance} Pkt. (Grenze: {blockingRule.threshold_points} Pkt.).
            Sobald das Konto wieder über der Grenze liegt, wird der Timer automatisch entsperrt.
          </div>
        </div>
      ) : (
        <>
          <div className="row-between">
            <div>
              <div className="muted small">Restzeit verfügbar</div>
              <div
                className="timer-display"
                style={{ color: remainingSeconds === 0 && elapsedSeconds > 0 ? '#f87171' : undefined }}
              >
                {formatSeconds(remainingSeconds)}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="muted small">Konto-Guthaben</div>
              <div className="tabular" style={{ fontWeight: 700 }}>{profile.gaming_minutes_balance} Min.</div>
              {elapsedSeconds > 0 && (
                <div className="muted small tabular">
                  Verbraucht: {formatSeconds(elapsedSeconds)} · danach {remainingAfterBooking} Min.
                </div>
              )}
            </div>
          </div>

          {!isRunning && elapsedSeconds > 0 && remainingSeconds > 0 && (
            <div className="small muted">
              Pausiert – tippe auf <strong>Beenden &amp; abbuchen</strong>, um {bookableMinutes} Min. fest vom Guthaben abzuziehen.
            </div>
          )}

          {remainingSeconds === 0 && elapsedSeconds > 0 && (
            <div className="alert-box small">
              Spielzeit ist abgelaufen – bitte Session jetzt beenden &amp; abbuchen ({bookableMinutes} Min.).
            </div>
          )}

          <div className="row">
            {!isRunning ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={saving || remainingSeconds <= 0}
                onClick={() => void handleStart()}
              >
                <Play size={15} /> {elapsedSeconds > 0 ? 'Fortsetzen' : 'Starten'}
              </button>
            ) : (
              <button
                type="button"
                className="btn"
                disabled={saving}
                onClick={() => void handlePause()}
              >
                <Pause size={15} /> Pause
              </button>
            )}

            {(isRunning || elapsedSeconds > 0) && (
              <button
                type="button"
                className="btn btn-danger"
                disabled={saving}
                onClick={() => void handleStopAndBook()}
              >
                <Square size={14} />{' '}
                {bookableMinutes > 0
                  ? `Beenden & abbuchen (${bookableMinutes} Min.)`
                  : 'Stoppen (0 Min.)'}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
