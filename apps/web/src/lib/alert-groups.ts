/**
 * One incident per train: a train can have several open alerts at once (e.g. running late
 * AND no position), which are separate conditions in the data but one thing to an operator.
 */
import type { AlertDto, AlertSeverity, TrainKey } from '@rail/shared';
import { trainLabel } from './format';

export interface AlertGroup {
  trainKey: TrainKey;
  label: string;
  severity: AlertSeverity;     // worst in the group
  since: string;               // earliest openedAt (ISO)
  resolvedAt: string | null;   // latest resolvedAt (ISO), for resolved groups
  alerts: AlertDto[];          // most severe first
}

export const SEVERITY_RANK: Record<AlertSeverity, number> = { info: 0, warning: 1, critical: 2 };
const bySeverityDesc = (a: { severity: AlertSeverity }, b: { severity: AlertSeverity }) =>
  SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];

const num = (v: unknown) => (typeof v === 'number' ? v : null);

/** The condition without the train name, since the group header already says which train. */
export function conditionText(a: AlertDto): string {
  switch (a.type) {
    case 'RUNNING_LATE': {
      const m = num(a.details.delayMinutes);
      return m === null ? a.message : `Running ${m} min late`;
    }
    case 'STOPPED_TOO_LONG': {
      const m = num(a.details.stoppedMinutes);
      return m === null ? a.message : `Stopped for ${m} min away from a station`;
    }
    case 'SIGNAL_LOST': {
      const m = num(a.details.silentMinutes);
      return m === null ? a.message : `No position for ${m} min`;
    }
  }
}

const maxIso = (a: string | null, b: string | null) => (a === null ? b : b === null ? a : a > b ? a : b);

export function groupAlertsByTrain(alerts: AlertDto[]): AlertGroup[] {
  const groups = new Map<TrainKey, AlertGroup>();

  for (const a of alerts) {
    const g = groups.get(a.trainKey);
    if (!g) {
      groups.set(a.trainKey, {
        trainKey: a.trainKey,
        label: trainLabel(a),
        severity: a.severity,
        since: a.openedAt,
        resolvedAt: a.resolvedAt,
        alerts: [a],
      });
      continue;
    }
    g.alerts.push(a);
    if (SEVERITY_RANK[a.severity] > SEVERITY_RANK[g.severity]) g.severity = a.severity;
    if (a.openedAt < g.since) g.since = a.openedAt;
    g.resolvedAt = maxIso(g.resolvedAt, a.resolvedAt);
    // Older alerts may predate trainType; take the label from any alert that has it.
    if (a.trainType && g.label === `Train ${a.trainNumber}`) g.label = trainLabel(a);
  }

  const lastActivity = (g: AlertGroup) => g.resolvedAt ?? g.alerts.reduce((m, a) => (a.openedAt > m ? a.openedAt : m), g.since);

  return [...groups.values()]
    .map((g) => ({ ...g, alerts: [...g.alerts].sort(bySeverityDesc) }))
    .sort((a, b) => bySeverityDesc(a, b) || lastActivity(b).localeCompare(lastActivity(a)));
}
