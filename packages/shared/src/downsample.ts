/**
 * Downsampling for time-series charts.
 *
 * Lives in shared (pure, browser-safe) so the API uses it server-side and the
 * web app could reuse it client-side if needed.
 *
 * Talking point: why LTTB (Largest-Triangle-Three-Buckets) instead of "every Nth point"
 * or bucket averages? Averaging flattens exactly the things an operator cares about:
 * a sudden stop or a speed restriction. LTTB keeps visually significant points, so
 * the dips survive. See docs/ARCHITECTURE.md § Downsampling.
 */
import type { SpeedPoint } from './api.js';

/**
 * Reduce `points` to at most `threshold` points using LTTB.
 * Input must be sorted by time ascending. First and last points are always kept.
 *
 *  1. Keep points[0]. Split the middle (n - 2 points) into (threshold - 2) buckets.
 *  2. For each bucket, average the *next* bucket into one point.
 *  3. Keep the point in the current bucket forming the largest triangle with
 *     (previously kept point, next-bucket average).
 *  4. Keep the last point.
 * O(n), single pass.
 */
export function lttb(points: SpeedPoint[], threshold: number): SpeedPoint[] {
  const n = points.length;
  if (threshold >= n || threshold < 3) return points;

  const out: SpeedPoint[] = [points[0]!];
  const bucketSize = (n - 2) / (threshold - 2);
  let prev = 0; // index of the last kept point

  for (let i = 0; i < threshold - 2; i++) {
    // Average of the next bucket (the last bucket's "next" is the final point).
    const nextStart = Math.floor((i + 1) * bucketSize) + 1;
    const nextEnd = Math.min(Math.floor((i + 2) * bucketSize) + 1, n);
    let avgX = 0;
    let avgY = 0;
    for (let j = nextStart; j < nextEnd; j++) {
      avgX += points[j]![0];
      avgY += points[j]![1];
    }
    avgX /= nextEnd - nextStart;
    avgY /= nextEnd - nextStart;

    // Largest triangle in the current bucket.
    const start = Math.floor(i * bucketSize) + 1;
    const end = Math.floor((i + 1) * bucketSize) + 1;
    const [ax, ay] = points[prev]!;
    let maxArea = -1;
    let chosen = start;
    for (let j = start; j < end; j++) {
      const [x, y] = points[j]!;
      const area = Math.abs((ax - avgX) * (y - ay) - (ax - x) * (avgY - ay));
      if (area > maxArea) {
        maxArea = area;
        chosen = j;
      }
    }

    out.push(points[chosen]!);
    prev = chosen;
  }

  out.push(points[n - 1]!);
  return out;
}
