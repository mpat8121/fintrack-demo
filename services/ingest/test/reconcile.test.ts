import { describe, expect, it } from 'vitest';
import type { AlertDoc } from '@rail/db';
import type { TrainState } from '@rail/shared';
import { planAlertChanges } from '../src/alerts/reconcile.js';
import type { RuleContext } from '../src/alerts/rules.js';

const NOW = new Date('2026-12-09T09:00:00Z');
const ctx: RuleContext = { now: NOW, isAtStation: () => false };

const state = (trainNumber: number, overrides: Partial<TrainState> = {}): TrainState => ({
  trainKey: `2026-12-09:${trainNumber}`,
  trainNumber,
  departureDate: '2026-12-09',
  trainType: 'IC',
  location: [25, 61],
  speedKmh: 100,
  lastPositionAt: NOW,
  lastIngestedAt: NOW,
  stoppedSince: null,
  delayMinutes: 0,
  delayUpdatedAt: NOW,
  runningCurrently: true,
  ...overrides,
});

const openAlert = (trainNumber: number, type: AlertDoc['type']): AlertDoc => ({
  _id: `${type}:2026-12-09:${trainNumber}:2026-12-09T08:30:00.000Z`,
  type,
  severity: 'warning',
  status: 'open',
  trainKey: `2026-12-09:${trainNumber}`,
  trainNumber,
  departureDate: '2026-12-09',
  message: 'old message',
  openedAt: new Date('2026-12-09T08:30:00Z'),
  lastSeenAt: new Date('2026-12-09T08:59:00Z'),
  resolvedAt: null,
  details: {},
});

describe('planAlertChanges', () => {
  it('opens an alert for a new condition', () => {
    const plan = planAlertChanges([state(1, { delayMinutes: 15 })], [], ctx);

    expect(plan.refresh).toEqual([]);
    expect(plan.resolve).toEqual([]);
    expect(plan.open).toEqual([
      {
        _id: 'RUNNING_LATE:2026-12-09:1:2026-12-09T09:00:00.000Z',
        type: 'RUNNING_LATE',
        severity: 'warning',
        status: 'open',
        trainKey: '2026-12-09:1',
        trainNumber: 1,
        trainType: 'IC',
        departureDate: '2026-12-09',
        message: 'IC 1 running 15 min late',
        openedAt: NOW,
        lastSeenAt: NOW,
        resolvedAt: null,
        details: { delayMinutes: 15 },
      },
    ]);
  });

  it('refreshes an alert whose condition still holds instead of opening a duplicate', () => {
    const existing = openAlert(1, 'RUNNING_LATE');
    const plan = planAlertChanges([state(1, { delayMinutes: 20 })], [existing], ctx);

    expect(plan.open).toEqual([]);
    expect(plan.resolve).toEqual([]);
    expect(plan.refresh).toEqual([
      { id: existing._id, severity: 'warning', message: 'IC 1 running 20 min late', details: { delayMinutes: 20 }, trainType: 'IC' },
    ]);
  });

  it('resolves an alert whose condition has cleared', () => {
    const existing = openAlert(1, 'RUNNING_LATE');
    const plan = planAlertChanges([state(1, { delayMinutes: 3 })], [existing], ctx);
    expect(plan).toEqual({ open: [], refresh: [], resolve: [existing._id] });
  });

  it('resolves alerts for trains no longer being tracked', () => {
    const existing = openAlert(7, 'SIGNAL_LOST');
    const plan = planAlertChanges([], [existing], ctx);
    expect(plan.resolve).toEqual([existing._id]);
  });

  it('handles different alert types on the same train independently', () => {
    const late = openAlert(1, 'RUNNING_LATE');
    const stopped = openAlert(1, 'STOPPED_TOO_LONG');
    // Still late, but moving again
    const plan = planAlertChanges([state(1, { delayMinutes: 15 })], [late, stopped], ctx);

    expect(plan.refresh.map((r) => r.id)).toEqual([late._id]);
    expect(plan.resolve).toEqual([stopped._id]);
    expect(plan.open).toEqual([]);
  });
});
