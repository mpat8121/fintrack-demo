import { describe, expect, it } from 'vitest';
import type { TrainState } from '@rail/shared';
import { evaluateRules, runningLate, signalLost, stoppedTooLong, type RuleContext } from '../src/alerts/rules.js';

const NOW = new Date('2026-12-09T09:00:00Z');
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000);

const state = (overrides: Partial<TrainState> = {}): TrainState => ({
  trainKey: '2026-12-09:1',
  trainNumber: 1,
  departureDate: '2026-12-09',
  trainType: 'IC',
  location: [25, 61],
  speedKmh: 120,
  lastPositionAt: minutesAgo(0.5),
  lastIngestedAt: minutesAgo(0.5),
  stoppedSince: null,
  delayMinutes: 0,
  delayUpdatedAt: minutesAgo(1),
  runningCurrently: true,
  ...overrides,
});

const ctx = (atStation = false): RuleContext => ({ now: NOW, isAtStation: () => atStation });

describe('alert rules', () => {
  describe('runningLate', () => {
    it('fires when delay exceeds the threshold', () => {
      expect(runningLate(state({ delayMinutes: 14 }), ctx())).toMatchObject({
        type: 'RUNNING_LATE',
        severity: 'warning',
        message: 'IC 1 running 14 min late',
        details: { delayMinutes: 14 },
      });
    });

    it('is critical beyond 30 minutes', () => {
      expect(runningLate(state({ delayMinutes: 31 }), ctx())?.severity).toBe('critical');
    });

    it('does not fire at exactly the threshold', () => {
      expect(runningLate(state({ delayMinutes: 10 }), ctx())).toBeNull();
    });

    it('does not fire when delay is unknown (null)', () => {
      expect(runningLate(state({ delayMinutes: null }), ctx())).toBeNull();
    });
  });

  describe('stoppedTooLong', () => {
    const stopped = state({ speedKmh: 0, stoppedSince: minutesAgo(7) });

    it('fires when stopped longer than the threshold away from a station', () => {
      expect(stoppedTooLong(stopped, ctx(false))).toMatchObject({
        type: 'STOPPED_TOO_LONG',
        severity: 'warning',
        message: 'IC 1 stopped for 7 min away from a station',
        details: { stoppedMinutes: 7, location: [25, 61] },
      });
    });

    it('does not fire when stopped at a station', () => {
      expect(stoppedTooLong(stopped, ctx(true))).toBeNull();
    });

    it('does not fire when stopped for less than the threshold', () => {
      expect(stoppedTooLong(state({ speedKmh: 0, stoppedSince: minutesAgo(4) }), ctx())).toBeNull();
    });

    it('does not fire when moving', () => {
      expect(stoppedTooLong(state({ stoppedSince: null }), ctx())).toBeNull();
    });
  });

  describe('signalLost', () => {
    it('fires when no position for longer than the threshold', () => {
      expect(signalLost(state({ lastPositionAt: minutesAgo(6) }), ctx())).toMatchObject({
        type: 'SIGNAL_LOST',
        severity: 'warning',
        message: 'No position from IC 1 for 6 min',
        details: { silentMinutes: 6 },
      });
    });

    it('does not fire while positions are fresh', () => {
      expect(signalLost(state({ lastPositionAt: minutesAgo(4) }), ctx())).toBeNull();
    });
  });

  describe('evaluateRules', () => {
    it('returns every condition that holds', () => {
      const s = state({ delayMinutes: 20, speedKmh: 0, stoppedSince: minutesAgo(8), lastPositionAt: minutesAgo(6) });
      expect(evaluateRules(s, ctx()).map((a) => a.type)).toEqual(['RUNNING_LATE', 'STOPPED_TOO_LONG', 'SIGNAL_LOST']);
    });

    it('raises nothing for a train that has finished its run', () => {
      const s = state({ runningCurrently: false, delayMinutes: 20, stoppedSince: minutesAgo(30), lastPositionAt: minutesAgo(30) });
      expect(evaluateRules(s, ctx())).toEqual([]);
    });

    it('falls back to "Train" when the type is unknown', () => {
      const s = state({ trainType: undefined, delayMinutes: 12 });
      expect(evaluateRules(s, ctx())[0]?.message).toBe('Train 1 running 12 min late');
    });
  });
});
