/**
 * Late and duplicate data handling.
 *
 * Polling /train-locations/latest every 30s will often return the SAME sample twice
 * (the train hasn't reported since), and network retries can replay a whole batch.
 * Time-series collections can't enforce a unique index, so we dedupe here using a
 * per-train high-water mark: train_state.lastPositionAt.
 *
 *   ts >  watermark → new: insert + advance watermark
 *   ts == watermark → duplicate: drop
 *   ts <  watermark → late/out-of-order: drop (counted). For the live view a late sample is stale.
 *                     At Telemattica scale you'd still persist it to the raw store, see ARCHITECTURE.md.
 */
import type { PositionSample, TrainKey } from '@rail/shared';

export interface DedupeResult {
  fresh: PositionSample[];
  duplicates: number;
  late: number;
}

/**
 * `watermarks` comes from train_state (trainKey → lastPositionAt).
 * Also handles duplicates *within* the batch (same trainKey + ts twice).
 */
export function filterNewSamples(
  samples: PositionSample[],
  watermarks: ReadonlyMap<TrainKey, Date>,
): DedupeResult {
  const result: DedupeResult = { fresh: [], duplicates: 0, late: 0 };
  const seenInBatch = new Set<string>();

  for (const s of samples) {
    const ts = s.ts.getTime();
    const batchKey = `${s.trainKey}@${ts}`;
    if (seenInBatch.has(batchKey)) {
      result.duplicates++;
      continue;
    }
    seenInBatch.add(batchKey);

    const watermark = watermarks.get(s.trainKey)?.getTime();
    if (watermark === undefined || ts > watermark) result.fresh.push(s);
    else if (ts === watermark) result.duplicates++;
    else result.late++;
  }

  return result;
}
