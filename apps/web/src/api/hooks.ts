/**
 * Server state via TanStack Query: caching, polling, request de-duplication and
 * cancellation for free. Polling matches the backend's 30s ingest cadence.
 * (Scale answer: swap polling for WebSocket/SSE push, see ARCHITECTURE.md.)
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { API_DEFAULTS, type AlertStatus, type TrainKey } from '@rail/shared';
import { api } from './client';

const POLL_MS = 30_000;

export const useLiveTrains = () =>
  useQuery({
    queryKey: ['trains', 'live'],
    queryFn: ({ signal }) => api.liveTrains(signal),
    refetchInterval: POLL_MS,
  });

export const useSpeedSeries = (trainKey: TrainKey | null, maxPoints: number = API_DEFAULTS.speedMaxPoints) =>
  useQuery({
    queryKey: ['trains', trainKey, 'speed', maxPoints],
    queryFn: ({ signal }) => api.speedSeries(trainKey!, maxPoints, signal),
    enabled: trainKey !== null,
    refetchInterval: POLL_MS,
    placeholderData: keepPreviousData, // no flash to empty when switching trains
  });

export const useAlerts = (status: AlertStatus, enabled = true) =>
  useQuery({
    queryKey: ['alerts', status],
    queryFn: ({ signal }) => api.alerts(status, signal),
    refetchInterval: POLL_MS,
    enabled,
  });
