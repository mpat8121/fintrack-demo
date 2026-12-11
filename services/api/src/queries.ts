/**
 * Data access for the API: Mongo queries + mapping to wire DTOs.
 * Routes stay thin; this is where the query/index design lives.
 * Each function takes the collections as a parameter, so tests can point them at a test database.
 */
import type { AlertDoc, Collections } from '@rail/db';
import {
  API_DEFAULTS,
  lttb,
  type AlertDto,
  type AlertStatus,
  type AlertsResponse,
  type LiveTrainsResponse,
  type SpeedPoint,
  type SpeedSeriesResponse,
  type TrainKey,
} from '@rail/shared';

/**
 * Trains with a position in the last few minutes (index: train_state.lastPositionAt),
 * plus a count of open alerts per train from one small aggregate, merged in memory.
 */
export async function getLiveTrains(c: Collections, now: Date): Promise<LiveTrainsResponse> {
  const since = new Date(now.getTime() - API_DEFAULTS.liveTrainMaxAgeMinutes * 60_000);

  const [states, alertCounts] = await Promise.all([
    c.trainState.find({ lastPositionAt: { $gte: since } }).sort({ trainNumber: 1 }).toArray(),
    c.alerts
      .aggregate<{ _id: TrainKey; count: number }>([
        { $match: { status: 'open' } },
        { $group: { _id: '$trainKey', count: { $sum: 1 } } },
      ])
      .toArray(),
  ]);
  const openByTrain = new Map(alertCounts.map((a) => [a._id, a.count]));

  return {
    generatedAt: now.toISOString(),
    trains: states.map((s) => ({
      trainKey: s.trainKey,
      trainNumber: s.trainNumber,
      departureDate: s.departureDate,
      trainType: s.trainType,
      location: s.location,
      speedKmh: s.speedKmh,
      delayMinutes: s.delayMinutes ?? null,
      lastPositionAt: s.lastPositionAt.toISOString(),
      openAlertCount: openByTrain.get(s.trainKey) ?? 0,
    })),
  };
}

/**
 * One train's speed over a time range (index: meta.trainKey + ts), downsampled with LTTB.
 * Only ts + speed are projected: the time-series store reads just those columns.
 *
 * Scale note: for long ranges, pre-aggregated rollups (per-minute min/max/avg) beat
 * reading raw samples, see ARCHITECTURE.md.
 */
export async function getSpeedSeries(
  c: Collections,
  trainKey: TrainKey,
  from: Date,
  to: Date,
  maxPoints: number,
): Promise<SpeedSeriesResponse> {
  const docs = await c.positions
    .find({ 'meta.trainKey': trainKey, ts: { $gte: from, $lte: to } }, { projection: { _id: 0, ts: 1, speedKmh: 1 } })
    .sort({ ts: 1 })
    .toArray();

  const raw: SpeedPoint[] = docs.map((d) => [d.ts.getTime(), d.speedKmh]);
  const points = lttb(raw, maxPoints);

  return {
    trainKey,
    from: from.toISOString(),
    to: to.toISOString(),
    rawCount: raw.length,
    returnedCount: points.length,
    algorithm: points === raw ? 'none' : 'lttb',
    points,
  };
}

/** Alerts by status, newest first (index: status + openedAt). */
export async function getAlerts(c: Collections, status: AlertStatus, limit: number): Promise<AlertsResponse> {
  const docs = await c.alerts.find({ status }).sort({ openedAt: -1 }).limit(limit).toArray();
  return { alerts: docs.map(toAlertDto) };
}

function toAlertDto(a: AlertDoc): AlertDto {
  return {
    id: a._id,
    type: a.type,
    severity: a.severity,
    status: a.status,
    trainKey: a.trainKey,
    trainNumber: a.trainNumber,
    trainType: a.trainType,
    message: a.message,
    openedAt: a.openedAt.toISOString(),
    lastSeenAt: a.lastSeenAt.toISOString(),
    resolvedAt: a.resolvedAt?.toISOString() ?? null,
    details: a.details,
  };
}
