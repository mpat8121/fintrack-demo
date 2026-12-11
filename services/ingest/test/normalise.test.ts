import { describe, expect, it } from 'vitest';
import { normaliseLocations } from '../src/pipeline/normalise.js';
import type { RawTrainLocation } from '../src/digitraffic/types.js';

const NOW = new Date('2026-12-09T09:00:00.000Z');

const raw = (overrides: Partial<RawTrainLocation> = {}): RawTrainLocation => ({
  trainNumber: 1,
  departureDate: '2026-12-09',
  timestamp: '2026-12-09T08:59:30.000Z',
  location: { type: 'Point', coordinates: [25.13, 60.5] },
  speed: 120,
  ...overrides,
});

describe('normaliseLocations', () => {
  it('maps a valid raw location to a position sample', () => {
    const { samples, rejected } = normaliseLocations([raw()], NOW);

    expect(rejected).toEqual([]);
    expect(samples).toEqual([
      {
        trainKey: '2026-12-09:1',
        trainNumber: 1,
        departureDate: '2026-12-09',
        ts: new Date('2026-12-09T08:59:30.000Z'),
        location: [25.13, 60.5],
        speedKmh: 120,
      },
    ]);
  });

  it('rejects an unparseable timestamp', () => {
    const bad = raw({ timestamp: 'not-a-date' });
    const { samples, rejected } = normaliseLocations([bad], NOW);

    expect(samples).toEqual([]);
    expect(rejected).toEqual([{ raw: bad, reason: 'invalid timestamp' }]);
  });

  it('rejects a timestamp more than 2 minutes in the future', () => {
    const { rejected } = normaliseLocations([raw({ timestamp: '2026-12-09T09:02:01.000Z' })], NOW);
    expect(rejected.map((r) => r.reason)).toEqual(['timestamp in the future']);
  });

  it('accepts small clock skew (under 2 minutes ahead)', () => {
    const { samples } = normaliseLocations([raw({ timestamp: '2026-12-09T09:01:00.000Z' })], NOW);
    expect(samples).toHaveLength(1);
  });

  it('rejects coordinates outside the Finland bounding box', () => {
    const nullIsland = raw({ location: { type: 'Point', coordinates: [0, 0] } });
    const { rejected } = normaliseLocations([nullIsland], NOW);
    expect(rejected.map((r) => r.reason)).toEqual(['location out of bounds']);
  });

  it('rejects impossible speeds', () => {
    const { rejected } = normaliseLocations([raw({ speed: -1 }), raw({ speed: 251 })], NOW);
    expect(rejected.map((r) => r.reason)).toEqual(['speed out of range', 'speed out of range']);
  });

  it('keeps valid samples when others in the batch are rejected', () => {
    const { samples, rejected } = normaliseLocations([raw(), raw({ trainNumber: 2, speed: 999 })], NOW);
    expect(samples.map((s) => s.trainNumber)).toEqual([1]);
    expect(rejected).toHaveLength(1);
  });
});
