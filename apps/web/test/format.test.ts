import { describe, expect, it } from 'vitest';
import { formatDelay, formatDuration, trainLabel } from '../src/lib/format';

describe('trainLabel', () => {
  it('combines type and number', () => {
    expect(trainLabel({ trainType: 'IC', trainNumber: 20 })).toBe('IC 20');
  });

  it('falls back to "Train" when the type is unknown', () => {
    expect(trainLabel({ trainType: undefined, trainNumber: 20 })).toBe('Train 20');
  });
});

describe('formatDelay', () => {
  it.each([
    [null, 'Delay unknown'],
    [0, 'On time'],
    [12, '12 min late'],
    [1, '1 min late'],
    [-2, '2 min early'],
  ])('%s → %s', (minutes, expected) => {
    expect(formatDelay(minutes)).toBe(expected);
  });
});

describe('formatDuration', () => {
  const at = (iso: string) => new Date(iso);
  const NOW = at('2026-12-09T09:00:00Z');

  it.each([
    ['2026-12-09T08:59:40Z', 'under a minute'],
    ['2026-12-09T08:53:00Z', '7 min'],
    ['2026-12-09T07:55:00Z', '1 h 5 min'],
    ['2026-12-09T07:00:00Z', '2 h'],
  ])('since %s → %s', (from, expected) => {
    expect(formatDuration(at(from), NOW)).toBe(expected);
  });
});
