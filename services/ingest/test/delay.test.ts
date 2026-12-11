import { describe, expect, it } from 'vitest';
import { currentDelayMinutes } from '../src/pipeline/delay.js';
import type { RawTimeTableRow, RawTrain } from '../src/digitraffic/types.js';

const row = (overrides: Partial<RawTimeTableRow>): RawTimeTableRow => ({
  stationShortCode: 'HKI',
  type: 'DEPARTURE',
  scheduledTime: '2026-12-09T08:00:00.000Z',
  cancelled: false,
  ...overrides,
});

const train = (rows: RawTimeTableRow[], overrides: Partial<RawTrain> = {}): RawTrain => ({
  trainNumber: 1,
  departureDate: '2026-12-09',
  version: 1,
  trainType: 'IC',
  trainCategory: 'Long-distance',
  operatorShortCode: 'vr',
  runningCurrently: true,
  cancelled: false,
  timeTableRows: rows,
  ...overrides,
});

describe('currentDelayMinutes', () => {
  it('uses the latest row with an actualTime', () => {
    const t = train([
      row({ actualTime: '2026-12-09T08:01:00Z', differenceInMinutes: 1 }),
      row({ stationShortCode: 'PSL', type: 'ARRIVAL', actualTime: '2026-12-09T08:20:00Z', differenceInMinutes: 12 }),
      row({ stationShortCode: 'TPE', type: 'ARRIVAL', liveEstimateTime: '2026-12-09T09:40:00Z', differenceInMinutes: 15 }),
    ]);
    expect(currentDelayMinutes(t)).toBe(12);
  });

  it('returns null before departure', () => {
    const t = train([row({ liveEstimateTime: '2026-12-09T08:00:00Z', differenceInMinutes: 0 })]);
    expect(currentDelayMinutes(t)).toBeNull();
  });

  it('returns null for a cancelled train', () => {
    const t = train([row({ actualTime: '2026-12-09T08:01:00Z', differenceInMinutes: 1 })], { cancelled: true });
    expect(currentDelayMinutes(t)).toBeNull();
  });

  it('ignores cancelled rows', () => {
    const t = train([
      row({ actualTime: '2026-12-09T08:05:00Z', differenceInMinutes: 5 }),
      row({ stationShortCode: 'PSL', cancelled: true, actualTime: '2026-12-09T08:30:00Z', differenceInMinutes: 30 }),
    ]);
    expect(currentDelayMinutes(t)).toBe(5);
  });

  it('returns a negative number when running early', () => {
    const t = train([row({ actualTime: '2026-12-09T07:58:00Z', differenceInMinutes: -2 })]);
    expect(currentDelayMinutes(t)).toBe(-2);
  });
});
