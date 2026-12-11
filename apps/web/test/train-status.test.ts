import { describe, expect, it } from 'vitest';
import type { AlertDto, TrainSummaryDto } from '@rail/shared';
import { toTrainFeatures, trainStatus, worstSeverityByTrain } from '../src/lib/train-status';

const NOW = new Date('2026-12-09T09:00:00Z');

const train = (overrides: Partial<TrainSummaryDto> = {}): TrainSummaryDto => ({
  trainKey: '2026-12-09:1',
  trainNumber: 1,
  departureDate: '2026-12-09',
  trainType: 'IC',
  location: [25, 61],
  speedKmh: 100,
  delayMinutes: 0,
  lastPositionAt: '2026-12-09T08:59:30Z',
  openAlertCount: 0,
  ...overrides,
});

const alert = (trainKey: AlertDto['trainKey'], severity: AlertDto['severity']): AlertDto => ({
  id: `${trainKey}:${severity}`,
  type: 'RUNNING_LATE',
  severity,
  status: 'open',
  trainKey,
  trainNumber: 1,
  message: 'm',
  openedAt: '2026-12-09T08:50:00Z',
  lastSeenAt: '2026-12-09T08:59:00Z',
  resolvedAt: null,
  details: {},
});

describe('worstSeverityByTrain', () => {
  it('keeps the most severe open alert per train', () => {
    const map = worstSeverityByTrain([
      alert('2026-12-09:1', 'warning'),
      alert('2026-12-09:1', 'critical'),
      alert('2026-12-09:2', 'warning'),
    ]);
    expect(map.get('2026-12-09:1')).toBe('critical');
    expect(map.get('2026-12-09:2')).toBe('warning');
  });
});

describe('trainStatus', () => {
  it('is good when on time with no alerts', () => {
    expect(trainStatus(train(), undefined, NOW)).toBe('good');
  });

  it('is warning when more than 10 minutes late', () => {
    expect(trainStatus(train({ delayMinutes: 11 }), undefined, NOW)).toBe('warning');
  });

  it('follows the worst open alert', () => {
    expect(trainStatus(train(), 'warning', NOW)).toBe('warning');
    expect(trainStatus(train(), 'critical', NOW)).toBe('critical');
  });

  it('is stale when no position for over 5 minutes, regardless of alerts', () => {
    expect(trainStatus(train({ lastPositionAt: '2026-12-09T08:54:00Z' }), 'critical', NOW)).toBe('stale');
  });
});

describe('toTrainFeatures', () => {
  it('builds one GeoJSON point per train with label, status and selection', () => {
    const fc = toTrainFeatures(
      [train(), train({ trainKey: '2026-12-09:2', trainNumber: 2, trainType: undefined, location: [24, 60] })],
      [alert('2026-12-09:2', 'critical')],
      '2026-12-09:2',
      NOW,
    );

    expect(fc.type).toBe('FeatureCollection');
    expect(fc.features.map((f) => f.properties)).toEqual([
      { trainKey: '2026-12-09:1', label: 'IC 1', status: 'good', selected: false },
      { trainKey: '2026-12-09:2', label: 'Train 2', status: 'critical', selected: true },
    ]);
    expect(fc.features[1]?.geometry).toEqual({ type: 'Point', coordinates: [24, 60] });
  });
});
