/**
 * One poll cycle: the orchestration is complete; the steps it calls are the TODOs.
 *
 *   fetch locations ─► normalise ─► dedupe vs watermarks ─► write positions + train_state
 *   fetch live-trains since cursor ─► write delays/details ─► advance cursor
 *   load affected train_state ─► evaluate rules ─► reconcile alerts
 */
import { collections, getDb } from '@rail/db';
import { ALERT_THRESHOLDS } from '@rail/shared';
import { digitraffic } from './digitraffic/client.js';
import { normaliseLocations } from './pipeline/normalise.js';
import { filterNewSamples } from './pipeline/dedupe.js';
import { loadWatermarks, readCursor, writePositions, writeTrainDetails } from './pipeline/persist.js';
import { reconcileAlerts } from './alerts/reconcile.js';
import { loadStations, makeIsAtStation } from './stations.js';

export interface PollStats {
  fetched: number;
  rejected: number;
  inserted: number;
  duplicates: number;
  late: number;
  trainsUpdated: number;
  alerts: { opened: number; updated: number; resolved: number };
  durationMs: number;
}

export async function runPoll(now = new Date()): Promise<PollStats> {
  const started = Date.now();
  const c = collections(await getDb());

  // Fetch both feeds in parallel; they're independent.
  const cursor = await readCursor(c, 'live-trains');
  const [rawLocations, changedTrains, stations] = await Promise.all([
    digitraffic.latestLocations(),
    digitraffic.liveTrainsSince(cursor),
    loadStations(),
  ]);

  // Positions
  const { samples, rejected } = normaliseLocations(rawLocations, now);
  const watermarks = await loadWatermarks(c, [...new Set(samples.map((s) => s.trainKey))]);
  const { fresh, duplicates, late } = filterNewSamples(samples, watermarks);
  await writePositions(c, fresh, now);

  // Timetable / delays (advances the cursor itself, after a successful write)
  await writeTrainDetails(c, changedTrains, now);

  // Alerts: evaluate every train we've heard from recently (signal-lost needs the silent ones too).
  const recentCutoff = new Date(now.getTime() - 60 * 60_000);
  const states = await c.trainState.find({ lastIngestedAt: { $gte: recentCutoff } }).toArray();
  const alerts = await reconcileAlerts(c, states, {
    now,
    isAtStation: makeIsAtStation(stations, ALERT_THRESHOLDS.stationRadiusMetres),
  });

  return {
    fetched: rawLocations.length,
    rejected: rejected.length,
    inserted: fresh.length,
    duplicates,
    late,
    trainsUpdated: changedTrains.length,
    alerts,
    durationMs: Date.now() - started,
  };
}
