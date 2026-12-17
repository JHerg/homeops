import { useState } from 'react';
import { AlertTriangle, Check, Copy, ShieldAlert } from 'lucide-react';
import type { EscalationRule, Profile } from '../types/homeops';
import { getActiveEscalations, getEscalationsForProfile, renderEscalationTemplate } from '../lib/homeops-db';

interface EscalationPanelProps {
  profile: Profile;
  rules: EscalationRule[];
  showAllTemplates?: boolean;
}

export function EscalationPanel({
  profile,
  rules,
  showAllTemplates = false
}: EscalationPanelProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const applicableRules = getEscalationsForProfile(profile.id, rules);
  const activeRules = getActiveEscalations(profile.savings_points_balance, rules, profile.id);
  const visibleRules = showAllTemplates ? applicableRules : activeRules;

  async function copyText(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 2000);
  }

  if (visibleRules.length === 0) {
    return null;
  }

  return (
    <div className="card stack">
      <div className="row-between">
        <div className="row">
          <ShieldAlert size={18} color={activeRules.length > 0 ? '#f87171' : '#94a3b8'} />
          <h3 className="card-title">
            {showAllTemplates
              ? `Eskalationsstufen & Textvorlagen – ${profile.display_name}`
              : `Aktive Konsequenzen (${profile.savings_points_balance} Pkt.)`}
          </h3>
        </div>
        <span className={activeRules.length > 0 ? 'pill danger' : 'pill live'}>
          {activeRules.length > 0 ? `${activeRules.length} aktiv` : 'Keine Sperre aktiv'}
        </span>
      </div>

      {visibleRules.map((rule) => {
        const isActive = profile.savings_points_balance <= rule.threshold_points;
        const lockText = renderEscalationTemplate(rule.lock_template, profile);
        const unlockText = renderEscalationTemplate(rule.unlock_template, profile);

        return (
          <div key={rule.id} className="card-subtle stack" style={{ gap: 8 }}>
            <div className="row-between">
              <div className="row">
                {isActive && <AlertTriangle size={15} color="#f87171" />}
                <strong>{rule.label}</strong>
                <span className="pill">≤ {rule.threshold_points} Pkt.</span>
                {rule.profile_id === profile.id && (
                  <span className="pill" style={{ borderColor: profile.accent_color }}>
                    Nur {profile.display_name}
                  </span>
                )}
                {rule.blocks_gaming && <span className="pill danger">Sperrt Konsole/Timer</span>}
              </div>
              <span className={isActive ? 'pill danger' : 'pill'}>
                {isActive ? 'Aktiv' : 'Inaktiv'}
              </span>
            </div>

            {showAllTemplates && (
              <div className="stack" style={{ gap: 8 }}>
                <div>
                  <div className="row-between" style={{ marginBottom: 4 }}>
                    <span className="small muted">Sperr-Vorlage (Google Assistant / Gemini / Family Link)</span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => copyText(`lock-${rule.id}`, lockText)}
                    >
                      {copiedId === `lock-${rule.id}` ? <Check size={13} /> : <Copy size={13} />}
                      {copiedId === `lock-${rule.id}` ? 'Kopiert' : 'Kopieren'}
                    </button>
                  </div>
                  <div className="template-box">{lockText}</div>
                </div>

                <div>
                  <div className="row-between" style={{ marginBottom: 4 }}>
                    <span className="small muted">Entsperr-Vorlage</span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => copyText(`unlock-${rule.id}`, unlockText)}
                    >
                      {copiedId === `unlock-${rule.id}` ? <Check size={13} /> : <Copy size={13} />}
                      {copiedId === `unlock-${rule.id}` ? 'Kopiert' : 'Kopieren'}
                    </button>
                  </div>
                  <div className="template-box">{unlockText}</div>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
