import { AlertTriangle, CheckCircle2, Clock, ShieldAlert, Sparkles, Trophy } from 'lucide-react';
import type { DashboardData } from '../types/homeops';
import {
  getActiveEscalations,
  getPoolTasksForToday,
  getWeeklyTeamStats
} from '../lib/homeops-db';

interface PriorityStripProps {
  data: DashboardData;
  onJumpToAdmin: () => void;
  onJumpToEscalations: () => void;
  onJumpToOverview: () => void;
}

export function PriorityStrip({
  data,
  onJumpToAdmin,
  onJumpToEscalations,
  onJumpToOverview
}: PriorityStripProps) {
  const pendingTasksCount = data.pendingApprovals.length;
  const pendingRewards = data.rewardRequests.filter((r) => r.status === 'pending');
  const pendingRewardsCount = pendingRewards.length;
  const pendingCount = pendingTasksCount + pendingRewardsCount;
  const profileMap = new Map(data.profiles.map((p) => [p.id, p]));

  const criticalAlerts = data.profiles
    .filter((p) => p.role === 'child')
    .map((p) => ({
      profile: p,
      rules: getActiveEscalations(p.savings_points_balance, data.escalationRules, p.id)
    }))
    .filter((item) => item.rules.length > 0);

  const pendingNames = Array.from(
    new Set([
      ...data.pendingApprovals.map((r) => profileMap.get(r.profile_id)?.display_name),
      ...pendingRewards.map((r) => profileMap.get(r.profile_id)?.display_name)
    ].filter(Boolean))
  ).join(', ');

  const pendingBreakdown = [
    pendingTasksCount > 0 ? `${pendingTasksCount} Aufg.` : '',
    pendingRewardsCount > 0 ? `${pendingRewardsCount} Präm.` : ''
  ]
    .filter(Boolean)
    .join(' · ');

  const teamStats = getWeeklyTeamStats(data);
  const poolItems = getPoolTasksForToday(data.tasks, data.subtasks, data.taskRuns, data.runDate);
  const openPoolItems = poolItems.filter((item) => !item.claimedByProfileId);
  const openPoolPoints = openPoolItems.reduce((sum, item) => sum + item.task.reward_savings_points, 0);

  return (
    <section className="priority-strip" aria-label="Haushalts-Prioritäten">
      {/* 1. Eltern-Freigaben */}
      <button
        type="button"
        className={`priority-item ${pendingCount > 0 ? 'is-warn' : 'is-ok'}`}
        onClick={onJumpToAdmin}
      >
        {pendingCount > 0 ? <Clock size={15} /> : <CheckCircle2 size={15} />}
        <div className="priority-text">
          <span className="priority-kicker">Eltern-Freigaben</span>
          <span className="priority-value">
            {pendingCount > 0
              ? `${pendingCount} offen (${pendingBreakdown}${pendingNames ? ` · ${pendingNames}` : ''})`
              : 'Alles geprüft'}
          </span>
        </div>
      </button>

      {/* 2. Kritische Minus-Schwellen */}
      <button
        type="button"
        className={`priority-item ${criticalAlerts.length > 0 ? 'is-danger' : 'is-ok'}`}
        onClick={onJumpToEscalations}
      >
        {criticalAlerts.length > 0 ? <ShieldAlert size={15} /> : <AlertTriangle size={15} />}
        <div className="priority-text">
          <span className="priority-kicker">Minus-Schwellen</span>
          <span className="priority-value">
            {criticalAlerts.length > 0
              ? criticalAlerts
                  .map(
                    (c) =>
                      `${c.profile.display_name} (${c.profile.savings_points_balance} Pkt. · ${c.rules
                        .map((r) => r.affected_target)
                        .join(', ')})`
                  )
                  .join(' | ')
              : 'Alle Konten im grünen Bereich'}
          </span>
        </div>
      </button>

      {/* 3. Gemeinsames Familien-Wochenziel */}
      <button
        type="button"
        className="priority-item is-info"
        onClick={onJumpToOverview}
      >
        <Trophy size={15} />
        <div className="priority-text">
          <span className="priority-kicker">Familien-Wochenziel</span>
          <span className="priority-value tabular">
            {teamStats.totalPointsWeek} / {teamStats.goalPoints} Pkt. ({teamStats.goalPercent}%)
          </span>
        </div>
      </button>

      {/* 4. Offene Bonus-Börse */}
      <button
        type="button"
        className="priority-item is-energy"
        onClick={onJumpToOverview}
      >
        <Sparkles size={15} />
        <div className="priority-text">
          <span className="priority-kicker">Bonus-Börse</span>
          <span className="priority-value tabular">
            {openPoolItems.length > 0
              ? `${openPoolItems.length} frei (+${openPoolPoints} Pkt. möglich)`
              : 'Alle Bonus-Aufgaben übernommen'}
          </span>
        </div>
      </button>
    </section>
  );
}
