import { describe, expect, it } from 'vitest';
import { distanceMetres, makeIsAtStation } from '../src/stations.js';
import type { RawStation } from '../src/digitraffic/types.js';

const HELSINKI: RawStation = {
  stationShortCode: 'HKI',
  stationName: 'Helsinki asema',
  passengerTraffic: true,
  longitude: 24.941249,
  latitude: 60.172097,
};

describe('distanceMetres', () => {
  it('is zero for the same point', () => {
    expect(distanceMetres([24.94, 60.17], [24.94, 60.17])).toBe(0);
  });

  it('matches a known distance (Helsinki → Tampere ≈ 160 km)', () => {
    const d = distanceMetres([24.941249, 60.172097], [23.773, 61.4986]);
    expect(d).toBeGreaterThan(155_000);
    expect(d).toBeLessThan(165_000);
  });
});

describe('makeIsAtStation', () => {
  const isAtStation = makeIsAtStation([HELSINKI], 500);

  it('is true within the radius', () => {
    // ~330 m north of the station
    expect(isAtStation([24.941249, 60.175097])).toBe(true);
  });

  it('is false outside the radius', () => {
    // ~2.2 km north
    expect(isAtStation([24.941249, 60.192097])).toBe(false);
  });

  it('is false when there are no stations', () => {
    expect(makeIsAtStation([], 500)([24.941249, 60.172097])).toBe(false);
  });
});
