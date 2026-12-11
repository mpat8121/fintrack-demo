/**
 * One status per train for the map, derived client-side from data we already have
 * (live trains + open alerts), so the API stays simple.
 */
import { ALERT_THRESHOLDS, type AlertDto, type AlertSeverity, type TrainKey, type TrainSummaryDto } from '@rail/shared';
import { SEVERITY_RANK } from './alert-groups';
import { trainLabel } from './format';

export type TrainStatus = 'good' | 'warning' | 'critical' | 'stale';

export function worstSeverityByTrain(alerts: AlertDto[]): Map<TrainKey, AlertSeverity> {
  const worst = new Map<TrainKey, AlertSeverity>();
  for (const a of alerts) {
    const current = worst.get(a.trainKey);
    if (!current || SEVERITY_RANK[a.severity] > SEVERITY_RANK[current]) worst.set(a.trainKey, a.severity);
  }
  return worst;
}

export function trainStatus(train: TrainSummaryDto, worstAlert: AlertSeverity | undefined, now: Date): TrainStatus {
  const silentMs = now.getTime() - new Date(train.lastPositionAt).getTime();
  if (silentMs > ALERT_THRESHOLDS.signalLostMinutes * 60_000) return 'stale';
  if (worstAlert === 'critical') return 'critical';
  if (worstAlert === 'warning') return 'warning';
  if (train.delayMinutes !== null && train.delayMinutes > ALERT_THRESHOLDS.lateMinutes) return 'warning';
  return 'good';
}

export interface TrainFeatureProps {
  trainKey: TrainKey;
  label: string;
  status: TrainStatus;
  selected: boolean;
}

export interface TrainFeatureCollection {
  type: 'FeatureCollection';
  features: {
    type: 'Feature';
    geometry: { type: 'Point'; coordinates: [number, number] };
    properties: TrainFeatureProps;
  }[];
}

/** All trains as one GeoJSON source: one WebGL layer instead of hundreds of DOM markers. */
export function toTrainFeatures(
  trains: TrainSummaryDto[],
  openAlerts: AlertDto[],
  selected: TrainKey | null,
  now: Date,
): TrainFeatureCollection {
  const worst = worstSeverityByTrain(openAlerts);
  return {
    type: 'FeatureCollection',
    features: trains.map((t) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: t.location },
      properties: {
        trainKey: t.trainKey,
        label: trainLabel(t),
        status: trainStatus(t, worst.get(t.trainKey), now),
        selected: t.trainKey === selected,
      },
    })),
  };
}
