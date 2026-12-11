/**
 * Station proximity lookup, used to suppress "stopped too long" at platforms.
 * Station metadata rarely changes: fetch once per cold start and keep in memory.
 */
import type { LngLat } from '@rail/shared';
import { digitraffic } from './digitraffic/client.js';
import type { RawStation } from './digitraffic/types.js';

let stationsPromise: Promise<RawStation[]> | undefined;

export function loadStations(): Promise<RawStation[]> {
  stationsPromise ??= digitraffic.stations();
  return stationsPromise;
}

const EARTH_RADIUS_M = 6_371_000;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle (haversine) distance between two [lng, lat] points, in metres. */
export function distanceMetres([lng1, lat1]: LngLat, [lng2, lat2]: LngLat): number {
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
}

/**
 * Brute force: ~600 stations × ~150 trains per poll is ~90k distance checks, under a millisecond or so.
 * Scale answer: a geo index ($near on a 2dsphere index) or a spatial grid/geohash lookup.
 */
export function makeIsAtStation(stations: RawStation[], radiusMetres: number) {
  const points: LngLat[] = stations.map((s) => [s.longitude, s.latitude]);
  return (location: LngLat): boolean => points.some((p) => distanceMetres(location, p) <= radiusMetres);
}
