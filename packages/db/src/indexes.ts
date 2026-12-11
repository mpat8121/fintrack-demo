/**
 * Idempotent schema setup: safe to run on every deploy and locally.
 *
 * Design note: time-series collections do NOT support unique indexes, so we can't
 * dedupe positions with a unique (trainKey, ts) constraint. Instead the ingest
 * pipeline uses a per-train high-water mark (train_state.lastPositionAt) and only
 * inserts samples newer than it. See docs/ARCHITECTURE.md § Late and duplicate data.
 */
import type { Db } from 'mongodb';
import { COLLECTIONS, collections } from './collections.js';

const POSITIONS_TTL_SECONDS = 7 * 24 * 60 * 60;

export async function ensureIndexes(db: Db): Promise<void> {
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));

  if (!existing.has(COLLECTIONS.positions)) {
    await db.createCollection(COLLECTIONS.positions, {
      timeseries: { timeField: 'ts', metaField: 'meta', granularity: 'seconds' },
      expireAfterSeconds: POSITIONS_TTL_SECONDS,
    });
  }

  const c = collections(db);

  await Promise.all([
    // Speed chart query: one train, time range.
    c.positions.createIndex({ 'meta.trainKey': 1, ts: 1 }),

    // Live map query: trains seen recently.
    c.trainState.createIndex({ lastPositionAt: -1 }),

    // Invariant: at most one OPEN alert per (type, train). Makes alert writes idempotent
    // even if the ingest Lambda is invoked twice for the same tick (EventBridge is at-least-once).
    c.alerts.createIndex(
      { type: 1, trainKey: 1 },
      { unique: true, partialFilterExpression: { status: 'open' }, name: 'one_open_alert_per_type_train' },
    ),
    // Alert list query: newest open first.
    c.alerts.createIndex({ status: 1, openedAt: -1 }),
  ]);
}
