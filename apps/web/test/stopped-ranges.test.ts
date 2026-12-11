import { describe, expect, it } from 'vitest';
import type { SpeedPoint } from '@rail/shared';
import { stoppedRanges } from '../src/lib/stopped-ranges';

describe('stoppedRanges', () => {
  it('returns nothing for a train that never stopped', () => {
    expect(stoppedRanges([[0, 50], [1, 60]])).toEqual([]);
  });

  it('returns the start and end of each run of zero speed', () => {
    const points: SpeedPoint[] = [[0, 50], [1, 0], [2, 0], [3, 40], [4, 0], [5, 30]];
    expect(stoppedRanges(points)).toEqual([[1, 2], [4, 4]]);
  });

  it('closes a stop that is still ongoing at the end of the series', () => {
    expect(stoppedRanges([[0, 50], [1, 0], [2, 0]])).toEqual([[1, 2]]);
  });
});
