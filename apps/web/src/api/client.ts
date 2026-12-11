/**
 * Typed fetchers. Response types come from @rail/shared, the same contract the API is written
 * against, so a breaking API change fails `npm run typecheck` here.
 */
import type { AlertStatus, AlertsResponse, LiveTrainsResponse, SpeedSeriesResponse, TrainKey } from '@rail/shared';

const BASE = import.meta.env.VITE_API_BASE ?? '/api';

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { signal });
  if (!res.ok) throw new Error(`${path} → HTTP ${res.status}`);
  return (await res.json()) as T;
}

export const api = {
  liveTrains: (signal?: AbortSignal) => getJson<LiveTrainsResponse>('/trains', signal),

  speedSeries: (trainKey: TrainKey, maxPoints: number, signal?: AbortSignal) =>
    getJson<SpeedSeriesResponse>(
      `/trains/${encodeURIComponent(trainKey)}/speed?maxPoints=${maxPoints}`,
      signal,
    ),

  alerts: (status: AlertStatus, signal?: AbortSignal) =>
    getJson<AlertsResponse>(`/alerts?status=${status}`, signal),
};
