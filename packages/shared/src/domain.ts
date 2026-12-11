/**
 * Domain model: our own shapes, decoupled from Digitraffic's raw API types
 * (those live in services/ingest/src/digitraffic/types.ts and are mapped in normalise.ts).
 */
import type { TrainKey } from './train-key.js';

/** [longitude, latitude], GeoJSON order. */
export type LngLat = [lng: number, lat: number];

/** One telemetry sample for one train run. Stored in the `positions` time-series collection. */
export interface PositionSample {
  trainKey: TrainKey;
  trainNumber: number;
  departureDate: string; // YYYY-MM-DD
  ts: Date;              // device timestamp, NOT ingest time
  location: LngLat;
  speedKmh: number;
}

/** Latest known state of a train run. One document per run in `train_state`. */
export interface TrainState {
  trainKey: TrainKey;
  trainNumber: number;
  departureDate: string;
  trainType?: string;           // e.g. "IC", "HDM" (from live-trains)
  operator?: string;

  location: LngLat;
  speedKmh: number;
  lastPositionAt: Date;         // high-water mark used for dedupe / late-data rejection
  lastIngestedAt: Date;         // when *we* last saw it (for "signal lost")

  stoppedSince: Date | null;    // set when speed first hits 0, cleared when moving
  delayMinutes: number | null;  // from the latest actual timetable row
  delayUpdatedAt: Date | null;
  /** From live-trains. false once the run has finished: no alerts for parked trains. null = not known yet. */
  runningCurrently: boolean | null;
}

export const ALERT_TYPES = ['RUNNING_LATE', 'STOPPED_TOO_LONG', 'SIGNAL_LOST'] as const;
export type AlertType = (typeof ALERT_TYPES)[number];
export type AlertStatus = 'open' | 'resolved';
export type AlertSeverity = 'info' | 'warning' | 'critical';

export interface Alert {
  id: string;
  type: AlertType;
  severity: AlertSeverity;
  status: AlertStatus;
  trainKey: TrainKey;
  trainNumber: number;
  trainType?: string;    // e.g. "IC", "T": lets the UI label the train without another lookup
  departureDate: string;
  message: string;
  openedAt: Date;
  lastSeenAt: Date;      // last evaluation where the condition still held
  resolvedAt: Date | null;
  details: Record<string, unknown>; // e.g. { delayMinutes: 14 } or { stoppedMinutes: 7, location }
}

/** Thresholds live in one place so the UI can display them and tests can import them. */
export const ALERT_THRESHOLDS = {
  lateMinutes: 10,
  stoppedMinutes: 5,
  signalLostMinutes: 5,
  /** Don't flag "stopped" within this distance of a station: dwelling at a platform is normal. */
  stationRadiusMetres: 500,
} as const;
