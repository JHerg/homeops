import {
  ArrowUpCircle,
  CalendarCheck,
  Gamepad2,
  Gift,
  Scale,
  ShieldAlert,
  Sparkles,
  Trophy
} from 'lucide-react';
import type { DashboardData } from '../types/homeops';
import { getWeeklyTeamStats } from '../lib/homeops-db';

interface RulesViewProps {
  data: DashboardData;
}

export function RulesView({ data }: RulesViewProps) {
  const team = getWeeklyTeamStats(data);
  const profileMap = new Map(data.profiles.map((p) => [p.id, p]));

  const activeMilestones = data.milestones
    .filter((m) => m.is_active)
    .sort((a, b) => a.points_required - b.points_required);

  const activeRules = data.escalationRules
    .filter((r) => r.is_active)
    .sort((a, b) => b.threshold_points - a.threshold_points);

  return (
    <div className="stack">
      <div className="card row-between" style={{ padding: '12px 16px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.15rem' }}>So funktioniert HomeOps – unsere Familien-Regeln</h2>
          <div className="small muted">
            Klare Spielregeln für alle vier – transparent, fair und jederzeit live aktuell.
          </div>
        </div>
        <span className="pill live">Alle an einem Strang</span>
      </div>

      <div className="grid-2">
        {/* Karte 1: Aufgaben & Rhythmus */}
        <div className="card stack">
          <div className="row">
            <CalendarCheck size={18} color="#38bdf8" />
            <h3 className="card-title">1. Aufgaben &amp; Rhythmus</h3>
          </div>
          <div className="small" style={{ color: 'var(--text)' }}>
            Hake deine Aufgaben Schritt für Schritt ab – sobald alle Unterpunkte erledigt sind, geht die Aufgabe weiter:
          </div>
          <div className="stack small muted" style={{ gap: 6 }}>
            <div className="card-subtle">
              <strong style={{ color: 'var(--text)' }}>Eltern-Freigabe:</strong> Nach dem Einreichen prüfen Mama oder Papa kurz und geben frei – dann landen Punkte &amp; Spielzeit direkt auf deinem Konto.
            </div>
            <div className="card-subtle">
              <strong style={{ color: 'var(--text)' }}>Direkt-Gutschrift:</strong> Vertrauens-Aufgaben werden sofort nach dem letzten Haken automatisch gutgeschrieben.
            </div>
            <div className="card-subtle">
              <strong style={{ color: 'var(--text)' }}>Mehrwöchiger Rhythmus:</strong> Aufgaben wie <em>alle 2 Wochen</em> tauchen automatisch nur in ihrer fälligen Woche auf. Im <strong>Wochen-Plan</strong> siehst du unter <em>„Diese / Nächste Woche“</em> immer vorab, was dran ist.
            </div>
          </div>
        </div>

        {/* Karte 2: Bonus-Börse (Null Risiko) */}
        <div className="card stack">
          <div className="row-between">
            <div className="row">
              <Sparkles size={18} color="#34d399" />
              <h3 className="card-title">2. Bonus-Börse (Null Risiko)</h3>
            </div>
            <span className="pill live">Kein Minus-Risiko</span>
          </div>
          <div className="small" style={{ color: 'var(--text)' }}>
            Lust auf Extra-Spielzeit, schnellere Prämien oder ein Punkte-Polster? Schnapp dir einfach eine freie Zusatzaufgabe aus der Bonus-Börse!
          </div>
          <div className="stack small muted" style={{ gap: 6 }}>
            <div className="card-subtle">
              <strong style={{ color: 'var(--text)' }}>Zählt voll fürs Team:</strong> Jede erledigte Bonus-Aufgabe bringt dir deine Belohnung und pusht gleichzeitig das Familien-Wochenziel.
            </div>
            <div className="card-subtle">
              <strong style={{ color: 'var(--text)' }}>Kein Risiko, keine Strafe:</strong> Bonus-Aufgaben lösen niemals Minus-Punkte aus.
            </div>
            <div className="card-subtle">
              <strong style={{ color: 'var(--text)' }}>Doch keine Zeit?</strong> Solange sie noch offen ist, kannst du sie einfach über <strong>„Zurück in Bonus-Börse“</strong> ohne Punktabzug wieder für alle freigeben.
            </div>
          </div>
        </div>

        {/* Karte 3: Familien-Wochenziel & Streaks */}
        <div className="card stack">
          <div className="row-between">
            <div className="row">
              <Trophy size={18} color="#fbbf24" />
              <h3 className="card-title">3. Familien-Wochenziel &amp; Streaks</h3>
            </div>
            <span className={team.goalPercent >= 100 ? 'pill live tabular' : 'pill warn tabular'}>
              {team.totalPointsWeek} / {team.goalPoints} Pkt.
            </span>
          </div>
          <div
            className="card-subtle stack"
            style={{ gap: 6, borderColor: 'rgba(251, 191, 36, 0.35)' }}
          >
            <div className="small muted">Aktuelles Ziel dieser Woche</div>
            <strong style={{ fontSize: '0.98rem' }}>{team.goalReward}</strong>
            <div className="progress-bar" style={{ height: 7 }}>
              <div
                className={`progress-fill ${team.goalPercent >= 100 ? 'done' : ''}`}
                style={{ width: `${team.goalPercent}%` }}
              />
            </div>
            <div className="row-between small muted tabular">
              <span>Ziel: {team.goalPoints} Team-Punkte</span>
              <span>{team.goalPercent}% geschafft</span>
            </div>
          </div>
          <div className="small muted">
            <strong style={{ color: 'var(--text)' }}>Gemeinsam schaffen:</strong> Alle vier (Helene, Jacob, Mama &amp; Papa) zahlen mit jeder erledigten Aufgabe zusammen ein. Wer dranbleibt, baut seinen <strong>Streak</strong> aus und steigt im Rang auf (<em>Starter → Zuverlässig → Haushalts-Profi → Team-MVP</em>).
          </div>
        </div>

        {/* Karte 4: Spielzeit & Prämien */}
        <div className="card stack">
          <div className="row-between">
            <div className="row">
              <Gift size={18} color="#34d399" />
              <h3 className="card-title">4. Spielzeit &amp; Prämien</h3>
            </div>
            <span className="pill live">
              <Gamepad2 size={12} /> Minuten bleiben sicher
            </span>
          </div>
          <div className="small" style={{ color: 'var(--text)' }}>
            Einmal verdiente <strong>Spielminuten</strong> gehören dir: Sie können <strong>nie ins Minus</strong> gehen und werden durch verpasste Aufgaben <strong>nicht gekürzt</strong>.
          </div>
          <div className="small muted">
            Deine <strong>Sparpunkte</strong> kannst du im Tab <strong>Prämien</strong> direkt ohne PIN anfragen. Erst wenn Mama oder Papa die Anfrage freigeben, werden die Punkte abgebucht – Minuten-Prämien landen dann direkt auf deinem Spielzeit-Konto.
          </div>
          <div className="stack" style={{ gap: 6 }}>
            <div className="small muted" style={{ fontWeight: 600 }}>Aktuelle Prämien ({activeMilestones.length})</div>
            {activeMilestones.length === 0 ? (
              <div className="small muted">Aktuell noch keine Prämien hinterlegt.</div>
            ) : (
              <div className="row" style={{ gap: 6 }}>
                {activeMilestones.map((m) => {
                  const scoped = m.profile_id ? profileMap.get(m.profile_id) : null;
                  const mins = Number(m.reward_gaming_minutes) || 0;
                  return (
                    <span
                      key={m.id}
                      className="pill tabular"
                      style={scoped ? { borderColor: scoped.accent_color } : undefined}
                    >
                      <strong>{m.points_required} Pkt.</strong> · {m.title}
                      {mins > 0 ? ` (+${mins}m)` : ''}
                      {scoped ? ` · ${scoped.display_name}` : ''}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Karte 5: Fair-Play: Wann gibt es Minus-Punkte? */}
        <div className="card stack">
          <div className="row-between">
            <div className="row">
              <Scale size={18} color="#f59e0b" />
              <h3 className="card-title">5. Fair-Play: Wann gibt es Minus-Punkte?</h3>
            </div>
            <span className="pill warn">Stichtag 00:00 Uhr</span>
          </div>
          <div className="stack small muted" style={{ gap: 6 }}>
            <div className="card-subtle">
              <strong style={{ color: 'var(--text)' }}>Nur bei offenen Pflichtaufgaben:</strong> Wenn eine Pflichtaufgabe bis <strong>00:00 Uhr Ortszeit</strong> nicht erledigt und nicht eingereicht wurde (oder nach einer Ablehnung nicht nachgebessert wurde), werden am nächsten Tag die Strafpunkte abgezogen.
            </div>
            <div className="card-subtle" style={{ borderColor: 'rgba(16, 185, 129, 0.35)' }}>
              <strong style={{ color: '#6ee7b7' }}>Rechtzeitig eingereicht = komplett sicher:</strong> Aufgaben im Status <em>„Wartet auf Freigabe“</em> werden <strong>nie</strong> bestraft – auch wenn die Eltern erst am nächsten Tag draufschauen.
            </div>
            <div className="card-subtle">
              <strong style={{ color: 'var(--text)' }}>Was genau passiert?</strong> Es sinken ausschließlich die <strong>Sparpunkte</strong> und dein aktueller <strong>Streak</strong> startet wieder bei <code>0</code> (dein Bestwert und deine Spielminuten bleiben unangetastet).
            </div>
          </div>
        </div>

        {/* Karte 6: Minus-Stufen & Weg zurück */}
        <div className="card stack">
          <div className="row-between">
            <div className="row">
              <ShieldAlert size={18} color="#f87171" />
              <h3 className="card-title">6. Minus-Stufen &amp; Weg zurück</h3>
            </div>
            <span className="pill">{activeRules.length} aktive {activeRules.length === 1 ? 'Stufe' : 'Stufen'}</span>
          </div>

          {activeRules.length === 0 ? (
            <div className="small muted">Aktuell sind keine Minus-Stufen eingerichtet.</div>
          ) : (
            <div className="stack" style={{ gap: 6 }}>
              {activeRules.map((rule) => {
                const scoped = rule.profile_id ? profileMap.get(rule.profile_id) : null;
                return (
                  <div key={rule.id} className="card-subtle row-between small">
                    <div>
                      <div className="row" style={{ gap: 6 }}>
                        <strong className="tabular" style={{ color: '#fca5a5' }}>
                          ≤ {rule.threshold_points} Pkt.
                        </strong>
                        <strong>{rule.affected_target}</strong>
                        <span
                          className="pill"
                          style={scoped ? { borderColor: scoped.accent_color } : undefined}
                        >
                          {scoped ? `Nur ${scoped.display_name}` : 'Alle Kinder'}
                        </span>
                      </div>
                      <div className="muted" style={{ marginTop: 2 }}>
                        {rule.label}
                        {rule.blocks_gaming ? ' · sperrt zusätzlich den Spielzeit-Timer' : ''}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div
            className="card-subtle row small"
            style={{
              gap: 10,
              borderColor: 'rgba(16, 185, 129, 0.5)',
              background: 'rgba(16, 185, 129, 0.1)',
              color: '#a7f3d0'
            }}
          >
            <ArrowUpCircle size={18} color="#34d399" style={{ flexShrink: 0 }} />
            <div>
              <strong>Weg zurück ins Plus:</strong> Sobald dein Punktestand durch erledigte Aufgaben wieder über der Grenze liegt, wird die Stufe sofort automatisch aufgehoben.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
