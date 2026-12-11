/**
 * HTTP contract between services/api and apps/web.
 * Dates cross the wire as ISO strings, hence the separate DTO types.
 */
import type { AlertSeverity, AlertStatus, AlertType, LngLat } from './domain.js';
import type { TrainKey } from './train-key.js';

export interface TrainSummaryDto {
  trainKey: TrainKey;
  trainNumber: number;
  departureDate: string;
  trainType?: string;
  location: LngLat;
  speedKmh: number;
  delayMinutes: number | null;
  lastPositionAt: string;
  openAlertCount: number;
}

export interface LiveTrainsResponse {
  generatedAt: string;
  trains: TrainSummaryDto[];
}

/** [epochMillis, speedKmh]: compact tuples instead of objects, the chart takes them as-is. */
export type SpeedPoint = [t: number, speedKmh: number];

export interface SpeedSeriesResponse {
  trainKey: TrainKey;
  from: string;
  to: string;
  rawCount: number;       // points in range before downsampling
  returnedCount: number;  // points after downsampling (≤ maxPoints)
  algorithm: 'none' | 'lttb';
  points: SpeedPoint[];
}

export interface AlertDto {
  id: string;
  type: AlertType;
  severity: AlertSeverity;
  status: AlertStatus;
  trainKey: TrainKey;
  trainNumber: number;
  trainType?: string;
  message: string;
  openedAt: string;
  lastSeenAt: string;
  resolvedAt: string | null;
  details: Record<string, unknown>;
}

export interface AlertsResponse {
  alerts: AlertDto[];
}

export const API_DEFAULTS = {
  speedMaxPoints: 500,
  speedWindowHours: 6,
  liveTrainMaxAgeMinutes: 10,
} as const;
