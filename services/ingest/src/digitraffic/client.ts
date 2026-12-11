/**
 * Thin, typed wrapper over the Digitraffic REST API.
 * Digitraffic asks clients to send a `Digitraffic-User` header and accept gzip.
 */
import { config } from '../config.js';
import type { RawStation, RawTrain, RawTrainLocation } from './types.js';

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${config.digitrafficBaseUrl}${path}`, {
    headers: {
      'Digitraffic-User': config.digitrafficUser,
      'Accept-Encoding': 'gzip',
    },
    signal: AbortSignal.timeout(config.httpTimeoutMs),
  });
  if (!res.ok) throw new Error(`Digitraffic ${path} → HTTP ${res.status}`);
  return (await res.json()) as T;
}

export const digitraffic = {
  latestLocations: () => get<RawTrainLocation[]>('/train-locations/latest'),

  /** Incremental: only trains whose data changed after `version`. Pass 0 on first run. */
  liveTrainsSince: (version: number) => get<RawTrain[]>(`/live-trains?version=${version}`),

  stations: () => get<RawStation[]>('/metadata/stations'),

  /** Full-resolution history for one run (samples every few seconds). Useful for backfilling the chart. */
  locationHistory: (departureDate: string, trainNumber: number) =>
    get<RawTrainLocation[]>(`/train-locations/${departureDate}/${trainNumber}`),
};
