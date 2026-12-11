import { describe, expect, it } from 'vitest';
import { lttb, type SpeedPoint } from '../src/index.js';

/** 10,000 points at 120 km/h, one every 3s, with a 15-second stop (5 samples at 0) in the middle. */
function seriesWithShortStop(): SpeedPoint[] {
  return Array.from({ length: 10_000 }, (_, i): SpeedPoint => [i * 3_000, i >= 5_000 && i < 5_005 ? 0 : 120]);
}

describe('lttb', () => {
  it('returns input unchanged when already under the threshold', () => {
    const pts: SpeedPoint[] = [[0, 10], [1, 20], [2, 30]];
    expect(lttb(pts, 10)).toBe(pts);
  });

  it('returns exactly `threshold` points', () => {
    expect(lttb(seriesWithShortStop(), 500)).toHaveLength(500);
  });

  it('always keeps the first and last points', () => {
    const input = seriesWithShortStop();
    const out = lttb(input, 100);
    expect(out[0]).toEqual(input[0]);
    expect(out.at(-1)).toEqual(input.at(-1));
  });

  it('preserves a short stop (speed drops to 0) in a long series', () => {
    const out = lttb(seriesWithShortStop(), 100);
    expect(Math.min(...out.map(([, v]) => v))).toBe(0);
  });

  it('keeps output sorted by time', () => {
    const out = lttb(seriesWithShortStop(), 250);
    for (let i = 1; i < out.length; i++) expect(out[i]![0]).toBeGreaterThan(out[i - 1]![0]);
  });
});
