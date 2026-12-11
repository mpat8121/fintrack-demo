/**
 * Raw → domain mapping and validation. The only place that knows Digitraffic's shapes.
 */
import { toTrainKey, type PositionSample } from '@rail/shared';
import type { RawTrainLocation } from '../digitraffic/types.js';

export interface NormaliseResult {
  samples: PositionSample[];
  rejected: { raw: RawTrainLocation; reason: string }[];
}

/** Finland plus a margin (covers border stations and cross-border runs). */
const BOUNDS = { minLng: 15, maxLng: 35, minLat: 55, maxLat: 72 } as const;
/** Device clocks drift; tolerate a little, but a sample from well in the future is bad data. */
const MAX_CLOCK_SKEW_MS = 2 * 60_000;
const MAX_SPEED_KMH = 250;

/** Returns a rejection reason, or null if the sample is usable. */
function validate(raw: RawTrainLocation, ts: Date, now: Date): string | null {
  if (Number.isNaN(ts.getTime())) return 'invalid timestamp';
  if (ts.getTime() - now.getTime() > MAX_CLOCK_SKEW_MS) return 'timestamp in the future';

  const [lng, lat] = raw.location?.coordinates ?? [];
  if (
    lng === undefined || lat === undefined ||
    lng < BOUNDS.minLng || lng > BOUNDS.maxLng ||
    lat < BOUNDS.minLat || lat > BOUNDS.maxLat
  ) {
    return 'location out of bounds';
  }

  if (!(raw.speed >= 0 && raw.speed <= MAX_SPEED_KMH)) return 'speed out of range';
  return null;
}

export function normaliseLocations(raw: RawTrainLocation[], now: Date): NormaliseResult {
  const result: NormaliseResult = { samples: [], rejected: [] };

  for (const r of raw) {
    const ts = new Date(r.timestamp);
    const reason = validate(r, ts, now);
    if (reason) {
      result.rejected.push({ raw: r, reason });
      continue;
    }
    const [lng, lat] = r.location.coordinates;
    result.samples.push({
      trainKey: toTrainKey(r.departureDate, r.trainNumber),
      trainNumber: r.trainNumber,
      departureDate: r.departureDate,
      ts,
      location: [lng, lat],
      speedKmh: r.speed,
    });
  }

  return result;
}
