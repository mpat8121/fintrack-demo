/**
 * Alerts grouped by train (one incident per train, one line per condition), with an
 * Open / Resolved switch. Clicking a train selects it on the map and chart.
 * Severity always shows as a coloured mark plus a word.
 */
import { useMemo, useState } from 'react';
import type { AlertDto, AlertSeverity, AlertStatus, TrainKey } from '@rail/shared';
import { useAlerts } from '../api/hooks';
import { conditionText, groupAlertsByTrain } from '../lib/alert-groups';
import { formatClock, formatDuration } from '../lib/format';
import { useTheme } from '../lib/use-theme';

const SEVERITY_LABELS: Record<AlertSeverity, string> = { critical: 'Critical', warning: 'Warning', info: 'Info' };

interface Props {
  openAlerts: AlertDto[];
  openLoaded: boolean;
  now: Date;
  selected: TrainKey | null;
  onSelect: (key: TrainKey) => void;
}

export function AlertList({ openAlerts, openLoaded, now, selected, onSelect }: Props) {
  const { colors } = useTheme();
  const [status, setStatus] = useState<AlertStatus>('open');
  const resolved = useAlerts('resolved', status === 'resolved');

  const alerts = status === 'open' ? openAlerts : (resolved.data?.alerts ?? []);
  const loaded = status === 'open' ? openLoaded : resolved.isSuccess;
  const groups = useMemo(() => groupAlertsByTrain(alerts), [alerts]);
  const openTrainCount = useMemo(() => new Set(openAlerts.map((a) => a.trainKey)).size, [openAlerts]);

  const severityColor = (s: AlertSeverity) =>
    s === 'critical' ? colors.status.critical : s === 'warning' ? colors.status.warning : colors.status.stale;

  return (
    <section className="alerts-panel" aria-labelledby="alerts-heading">
      <div className="alerts-header">
        <h2 id="alerts-heading">Alerts</h2>
        <div className="segmented" role="group" aria-label="Alert status">
          {(['open', 'resolved'] as const).map((s) => (
            <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)}>
              {s === 'open' ? `Open (${openTrainCount})` : 'Resolved'}
            </button>
          ))}
        </div>
      </div>

      {loaded && groups.length === 0 && (
        <p className="alerts-empty">
          {status === 'open'
            ? 'No open alerts. Every tracked train is on time and reporting its position.'
            : 'No resolved alerts yet. They appear here once a condition clears.'}
        </p>
      )}

      <ul className="alert-list">
        {groups.map((g) => (
          <li key={g.trainKey}>
            <button
              type="button"
              className="alert-row"
              aria-current={g.trainKey === selected ? 'true' : undefined}
              onClick={() => onSelect(g.trainKey)}
            >
              <span className="alert-severity">
                <span className="status-dot" style={{ background: severityColor(g.severity) }} aria-hidden />
                {SEVERITY_LABELS[g.severity]}
              </span>
              <span className="alert-time muted">
                {status === 'open'
                  ? `Open for ${formatDuration(new Date(g.since), now)}`
                  : `Resolved at ${formatClock(new Date(g.resolvedAt!))}`}
              </span>
              <span className="alert-train">{g.label}</span>
              <span className="alert-conditions">
                {g.alerts.map((a) => (
                  <span key={a.id} className="alert-condition">
                    {conditionText(a)}
                    {a.status === 'resolved' && a.resolvedAt && (
                      <span className="muted">, lasted {formatDuration(new Date(a.openedAt), new Date(a.resolvedAt))}</span>
                    )}
                  </span>
                ))}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
