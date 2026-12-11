/**
 * Collection names and document shapes.
 *
 *  positions       time-series collection, one doc per telemetry sample (TTL 7 days)
 *  train_state     one doc per train run (latest position, delay, stoppedSince, watermark)
 *  alerts          one doc per alert occurrence; at most ONE open alert per (type, trainKey)
 *  ingest_cursors  incremental-fetch cursors, e.g. the Digitraffic live-trains `version`
 */
import type { Collection, Db } from 'mongodb';
import type { Alert, PositionSample, TrainKey, TrainState } from '@rail/shared';

export const COLLECTIONS = {
  positions: 'positions',
  trainState: 'train_state',
  alerts: 'alerts',
  ingestCursors: 'ingest_cursors',
} as const;

/**
 * Time-series docs: `ts` is the timeField, `meta` the metaField. Mongo groups samples
 * into buckets by meta, so per-train queries over a time range are cheap.
 */
export interface PositionDoc {
  ts: Date;
  meta: { trainKey: TrainKey; trainNumber: number; departureDate: string };
  location: { type: 'Point'; coordinates: [number, number] };
  speedKmh: number;
}

export type TrainStateDoc = TrainState & { _id: TrainKey };

export type AlertDoc = Omit<Alert, 'id'> & { _id: string };

export interface IngestCursorDoc {
  _id: string;          // e.g. 'live-trains'
  version: number;
  updatedAt: Date;
}

export function collections(db: Db) {
  return {
    positions: db.collection<PositionDoc>(COLLECTIONS.positions),
    trainState: db.collection<TrainStateDoc>(COLLECTIONS.trainState),
    alerts: db.collection<AlertDoc>(COLLECTIONS.alerts),
    ingestCursors: db.collection<IngestCursorDoc>(COLLECTIONS.ingestCursors),
  } satisfies Record<keyof typeof COLLECTIONS, Collection<any>>;
}

export type Collections = ReturnType<typeof collections>;

/** Map a domain sample to its stored shape. */
export function toPositionDoc(s: PositionSample): PositionDoc {
  return {
    ts: s.ts,
    meta: { trainKey: s.trainKey, trainNumber: s.trainNumber, departureDate: s.departureDate },
    location: { type: 'Point', coordinates: s.location },
    speedKmh: s.speedKmh,
  };
}
