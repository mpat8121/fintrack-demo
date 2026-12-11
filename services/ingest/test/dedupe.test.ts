import { describe, expect, it } from 'vitest';
import type { PositionSample, TrainKey } from '@rail/shared';
import { filterNewSamples } from '../src/pipeline/dedupe.js';

const sample = (trainNumber: number, iso: string): PositionSample => ({
  trainKey: `2026-12-09:${trainNumber}`,
  trainNumber,
  departureDate: '2026-12-09',
  ts: new Date(iso),
  location: [25, 60],
  speedKmh: 100,
});

const watermarks = (entries: [number, string][]) =>
  new Map<TrainKey, Date>(entries.map(([n, iso]) => [`2026-12-09:${n}`, new Date(iso)]));

describe('filterNewSamples', () => {
  it('keeps samples newer than the train watermark', () => {
    const s = sample(1, '2026-12-09T09:00:30Z');
    const result = filterNewSamples([s], watermarks([[1, '2026-12-09T09:00:00Z']]));
    expect(result).toEqual({ fresh: [s], duplicates: 0, late: 0 });
  });

  it('drops a sample equal to the watermark as a duplicate', () => {
    const result = filterNewSamples([sample(1, '2026-12-09T09:00:00Z')], watermarks([[1, '2026-12-09T09:00:00Z']]));
    expect(result).toEqual({ fresh: [], duplicates: 1, late: 0 });
  });

  it('drops a sample older than the watermark as late', () => {
    const result = filterNewSamples([sample(1, '2026-12-09T08:59:00Z')], watermarks([[1, '2026-12-09T09:00:00Z']]));
    expect(result).toEqual({ fresh: [], duplicates: 0, late: 1 });
  });

  it('keeps all samples for a train with no watermark yet', () => {
    const a = sample(1, '2026-12-09T09:00:00Z');
    const b = sample(1, '2026-12-09T09:00:30Z');
    expect(filterNewSamples([a, b], new Map()).fresh).toEqual([a, b]);
  });

  it('dedupes identical samples within one batch', () => {
    const a = sample(1, '2026-12-09T09:00:00Z');
    const result = filterNewSamples([a, { ...a }], new Map());
    expect(result).toEqual({ fresh: [a], duplicates: 1, late: 0 });
  });

  it('applies each train its own watermark', () => {
    const t1 = sample(1, '2026-12-09T09:00:30Z');
    const t2 = sample(2, '2026-12-09T09:00:30Z');
    const result = filterNewSamples([t1, t2], watermarks([[1, '2026-12-09T09:00:00Z'], [2, '2026-12-09T09:01:00Z']]));
    expect(result).toEqual({ fresh: [t1], duplicates: 0, late: 1 });
  });
});
