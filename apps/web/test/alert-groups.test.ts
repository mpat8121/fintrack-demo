import { describe, expect, it } from 'vitest';
import type { AlertDto } from '@rail/shared';
import { conditionText, groupAlertsByTrain } from '../src/lib/alert-groups';

const alert = (overrides: Partial<AlertDto>): AlertDto => ({
  id: 'id',
  type: 'RUNNING_LATE',
  severity: 'warning',
  status: 'open',
  trainKey: '2026-12-10:55827',
  trainNumber: 55827,
  trainType: 'T',
  message: 'T 55827 running 12 min late',
  openedAt: '2026-12-10T03:45:00.000Z',
  lastSeenAt: '2026-12-10T04:00:00.000Z',
  resolvedAt: null,
  details: { delayMinutes: 12 },
  ...overrides,
});

describe('conditionText', () => {
  it('describes each alert type without repeating the train', () => {
    expect(conditionText(alert({ type: 'RUNNING_LATE', details: { delayMinutes: 12 } }))).toBe('Running 12 min late');
    expect(conditionText(alert({ type: 'STOPPED_TOO_LONG', details: { stoppedMinutes: 7 } }))).toBe(
      'Stopped for 7 min away from a station',
    );
    expect(conditionText(alert({ type: 'SIGNAL_LOST', details: { silentMinutes: 33 } }))).toBe('No position for 33 min');
  });

  it('falls back to the server message when details are missing', () => {
    expect(conditionText(alert({ type: 'SIGNAL_LOST', details: {}, message: 'No position from T 1 for 6 min' }))).toBe(
      'No position from T 1 for 6 min',
    );
  });
});

describe('groupAlertsByTrain', () => {
  it('puts all of a train\'s alerts in one group', () => {
    const groups = groupAlertsByTrain([
      alert({ id: 'late', type: 'RUNNING_LATE' }),
      alert({ id: 'lost', type: 'SIGNAL_LOST', details: { silentMinutes: 33 } }),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({
      trainKey: '2026-12-10:55827',
      label: 'T 55827',
      severity: 'warning',
      since: '2026-12-10T03:45:00.000Z',
    });
    expect(groups[0]!.alerts.map((a) => a.id)).toEqual(['late', 'lost']);
  });

  it('takes the worst severity and the earliest opening time', () => {
    const [group] = groupAlertsByTrain([
      alert({ id: 'a', severity: 'warning', openedAt: '2026-12-10T03:50:00.000Z' }),
      alert({ id: 'b', type: 'STOPPED_TOO_LONG', severity: 'critical', openedAt: '2026-12-10T03:40:00.000Z' }),
    ]);
    expect(group).toMatchObject({ severity: 'critical', since: '2026-12-10T03:40:00.000Z' });
    // Most severe condition listed first
    expect(group!.alerts.map((a) => a.id)).toEqual(['b', 'a']);
  });

  it('orders groups by severity, then most recent first', () => {
    const groups = groupAlertsByTrain([
      alert({ id: '1', trainKey: '2026-12-10:1', trainNumber: 1, openedAt: '2026-12-10T03:00:00.000Z' }),
      alert({ id: '2', trainKey: '2026-12-10:2', trainNumber: 2, openedAt: '2026-12-10T04:00:00.000Z' }),
      alert({ id: '3', trainKey: '2026-12-10:3', trainNumber: 3, severity: 'critical', openedAt: '2026-12-10T02:00:00.000Z' }),
    ]);
    expect(groups.map((g) => g.trainKey)).toEqual(['2026-12-10:3', '2026-12-10:2', '2026-12-10:1']);
  });

  it('labels a train with unknown type as "Train N"', () => {
    const [group] = groupAlertsByTrain([alert({ trainType: undefined })]);
    expect(group!.label).toBe('Train 55827');
  });

  it('uses the latest resolution time for resolved groups', () => {
    const [group] = groupAlertsByTrain([
      alert({ id: 'a', status: 'resolved', resolvedAt: '2026-12-10T04:10:00.000Z' }),
      alert({ id: 'b', type: 'SIGNAL_LOST', status: 'resolved', resolvedAt: '2026-12-10T04:20:00.000Z' }),
    ]);
    expect(group!.resolvedAt).toBe('2026-12-10T04:20:00.000Z');
  });
});
