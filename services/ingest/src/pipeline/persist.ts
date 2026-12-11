/**
 * All writes for one poll. Kept separate from the pure logic so the latter is unit-testable
 * without a database.
 *
 * Ordering is deliberate: positions are written BEFORE the watermark in train_state moves.
 * A crash between the two means the next poll re-inserts the same sample (at-least-once,
 * a harmless duplicate point on the chart) rather than losing it (at-most-once).
 */
import type { AnyBulkWriteOperation } from 'mongodb';
import { ignoreDuplicateKeys, toPositionDoc, type Collections, type TrainStateDoc } from '@rail/db';
import { toTrainKey, type PositionSample, type TrainKey } from '@rail/shared';
import type { RawTrain } from '../digitraffic/types.js';
import { currentDelayMinutes } from './delay.js';

const LIVE_TRAINS_CURSOR = 'live-trains';

/** trainKey → lastPositionAt, for the trains in this batch. */
export async function loadWatermarks(c: Collections, keys: TrainKey[]): Promise<Map<TrainKey, Date>> {
  const docs = await c.trainState
    .find({ _id: { $in: keys } }, { projection: { lastPositionAt: 1 } })
    .toArray();
  return new Map(docs.filter((d) => d.lastPositionAt).map((d) => [d._id, d.lastPositionAt]));
}

/** The newest sample for each train in the batch: that's what train_state should reflect. */
export function latestPerTrain(samples: PositionSample[]): PositionSample[] {
  const latest = new Map<TrainKey, PositionSample>();
  for (const s of samples) {
    const current = latest.get(s.trainKey);
    if (!current || s.ts > current.ts) latest.set(s.trainKey, s);
  }
  return [...latest.values()];
}

/**
 * Upsert guarded by the watermark: only matches if this sample is newer than what's stored.
 * If the stored doc is newer, the filter misses, the upsert tries to insert the same _id and
 * fails with a duplicate-key error. That's "newer data already there", so it's swallowed.
 *
 * Written as an update *pipeline* so stoppedSince can be conditional on the existing value
 * in one atomic write: keep the original stop time while stopped, clear it when moving.
 */
function trainStateUpsert(s: PositionSample, now: Date): AnyBulkWriteOperation<TrainStateDoc> {
  return {
    updateOne: {
      filter: {
        _id: s.trainKey,
        $or: [{ lastPositionAt: { $lt: s.ts } }, { lastPositionAt: { $exists: false } }],
      },
      update: [
        {
          $set: {
            trainKey: s.trainKey,
            trainNumber: s.trainNumber,
            departureDate: s.departureDate,
            location: { $literal: s.location },
            speedKmh: s.speedKmh,
            lastPositionAt: s.ts,
            lastIngestedAt: now,
            stoppedSince: s.speedKmh === 0 ? { $ifNull: ['$stoppedSince', s.ts] } : null,
            // Fill shape on first insert; keep values the timetable feed already wrote.
            delayMinutes: { $ifNull: ['$delayMinutes', null] },
            delayUpdatedAt: { $ifNull: ['$delayUpdatedAt', null] },
            runningCurrently: { $ifNull: ['$runningCurrently', null] },
          },
        },
      ],
      upsert: true,
    },
  };
}

export async function writePositions(c: Collections, fresh: PositionSample[], now: Date): Promise<void> {
  if (fresh.length === 0) return;

  await c.positions.insertMany(fresh.map(toPositionDoc), { ordered: false });
  await ignoreDuplicateKeys(
    c.trainState.bulkWrite(latestPerTrain(fresh).map((s) => trainStateUpsert(s, now)), { ordered: false }),
  );
}

/**
 * Timetable-derived fields for trains that changed since the cursor. The cursor is advanced
 * only after the writes succeed, so a crash means re-fetching, never skipping. $max means
 * it can't move backwards even if two invocations race.
 */
export async function writeTrainDetails(c: Collections, trains: RawTrain[], now: Date): Promise<void> {
  if (trains.length === 0) return;

  await c.trainState.bulkWrite(
    trains.map((t) => {
      const trainKey = toTrainKey(t.departureDate, t.trainNumber);
      return {
        updateOne: {
          filter: { _id: trainKey },
          update: {
            $set: {
              trainType: t.trainType,
              operator: t.operatorShortCode,
              delayMinutes: currentDelayMinutes(t),
              delayUpdatedAt: now,
              runningCurrently: t.runningCurrently,
            },
            $setOnInsert: { trainKey, trainNumber: t.trainNumber, departureDate: t.departureDate },
          },
          upsert: true,
        },
      };
    }),
    { ordered: false },
  );

  const maxVersion = trains.reduce((max, t) => Math.max(max, t.version), 0);
  await c.ingestCursors.updateOne(
    { _id: LIVE_TRAINS_CURSOR },
    { $max: { version: maxVersion }, $set: { updatedAt: now } },
    { upsert: true },
  );
}

export async function readCursor(c: Collections, id: string = LIVE_TRAINS_CURSOR): Promise<number> {
  const doc = await c.ingestCursors.findOne({ _id: id });
  return doc?.version ?? 0;
}
