import type { SpeedPoint } from '@rail/shared';

/** [startMs, endMs] of each run of zero-speed points: shaded as "Stopped" on the chart. */
export function stoppedRanges(points: SpeedPoint[]): [number, number][] {
  const ranges: [number, number][] = [];
  let start: number | null = null;
  let last = 0;

  for (const [t, speed] of points) {
    if (speed === 0) {
      start ??= t;
      last = t;
    } else if (start !== null) {
      ranges.push([start, last]);
      start = null;
    }
  }
  if (start !== null) ranges.push([start, last]);
  return ranges;
}
