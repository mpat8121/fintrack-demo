import { describe, expect, it } from 'vitest';
import type { TrainState } from '@rail/shared';
import { useTestDb } from '../../../test-utils/mongo.js';
import { reconcileAlerts } from '../src/alerts/reconcile.js';

const db = useTestDb('reconcile');
const T0 = new Date('2026-12-09T09:00:00Z');
const T1 = new Date('2026-12-09T09:00:30Z');
const T2 = new Date('2026-12-09T09:01:00Z');
const ctx = (now: Date) => ({ now, isAtStation: () => false });

const lateTrain = (delayMinutes: number): TrainState => ({
  trainKey: '2026-12-09:1',
  trainNumber: 1,
  departureDate: '2026-12-09',
  trainType: 'IC',
  location: [25, 61],
  speedKmh: 100,
  lastPositionAt: T0,
  lastIngestedAt: T0,
  stoppedSince: null,
  delayMinutes,
  delayUpdatedAt: T0,
  runningCurrently: true,
});

describe('reconcileAlerts', () => {
  it('opens, keeps and then resolves an alert over successive polls', async () => {
    expect(await reconcileAlerts(db(), [lateTrain(15)], ctx(T0))).toEqual({ opened: 1, updated: 0, resolved: 0 });
    expect(await reconcileAlerts(db(), [lateTrain(18)], ctx(T1))).toEqual({ opened: 0, updated: 1, resolved: 0 });
    expect(await reconcileAlerts(db(), [lateTrain(4)], ctx(T2))).toEqual({ opened: 0, updated: 0, resolved: 1 });

    const alerts = await db().alerts.find().toArray();
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      status: 'resolved',
      openedAt: T0,
      lastSeenAt: T1,
      resolvedAt: T2,
      message: 'IC 1 running 18 min late',
      trainType: 'IC',
    });
  });

  it('is safe to run twice for the same tick (at-least-once scheduling)', async () => {
    await reconcileAlerts(db(), [lateTrain(15)], ctx(T0));
    await reconcileAlerts(db(), [lateTrain(15)], ctx(T0));
    expect(await db().alerts.countDocuments({ status: 'open' })).toBe(1);
  });

  it('reopens as a new alert after a previous one resolved', async () => {
    await reconcileAlerts(db(), [lateTrain(15)], ctx(T0));
    await reconcileAlerts(db(), [lateTrain(2)], ctx(T1));
    await reconcileAlerts(db(), [lateTrain(16)], ctx(T2));

    expect(await db().alerts.countDocuments({ status: 'resolved' })).toBe(1);
    expect(await db().alerts.countDocuments({ status: 'open' })).toBe(1);
  });
});
