/**
 * Alert rules: pure functions of (train state, now, context) → which conditions hold.
 * No I/O, so they're trivially unit-testable and could run anywhere (Lambda, edge device, stream processor).
 */
import { ALERT_THRESHOLDS, type AlertSeverity, type AlertType, type TrainState } from '@rail/shared';

export interface AlertCandidate {
  type: AlertType;
  severity: AlertSeverity;
  message: string;
  details: Record<string, unknown>;
}

export interface RuleContext {
  now: Date;
  /** True if the train's current location is within ALERT_THRESHOLDS.stationRadiusMetres of a station. */
  isAtStation: (location: TrainState['location']) => boolean;
}

export type Rule = (state: TrainState, ctx: RuleContext) => AlertCandidate | null;

const MINUTE = 60_000;
const minutesSince = (t: Date, now: Date) => Math.floor((now.getTime() - t.getTime()) / MINUTE);
const label = (s: TrainState) => `${s.trainType ?? 'Train'} ${s.trainNumber}`;

export const runningLate: Rule = (state) => {
  const delay = state.delayMinutes;
  if (delay === null || delay <= ALERT_THRESHOLDS.lateMinutes) return null;
  return {
    type: 'RUNNING_LATE',
    severity: delay > 30 ? 'critical' : 'warning',
    message: `${label(state)} running ${delay} min late`,
    details: { delayMinutes: delay },
  };
};

/** Dwelling at a platform is normal operation, not an incident, hence the station check. */
export const stoppedTooLong: Rule = (state, ctx) => {
  if (!state.stoppedSince) return null;
  const stoppedMs = ctx.now.getTime() - state.stoppedSince.getTime();
  if (stoppedMs <= ALERT_THRESHOLDS.stoppedMinutes * MINUTE) return null;
  if (ctx.isAtStation(state.location)) return null;

  const stoppedMinutes = minutesSince(state.stoppedSince, ctx.now);
  return {
    type: 'STOPPED_TOO_LONG',
    severity: stoppedMinutes > 15 ? 'critical' : 'warning',
    message: `${label(state)} stopped for ${stoppedMinutes} min away from a station`,
    details: { stoppedMinutes, location: state.location },
  };
};

/** The most "Telemattica" alert: device/comms health rather than train operations. */
export const signalLost: Rule = (state, ctx) => {
  const silentMs = ctx.now.getTime() - state.lastPositionAt.getTime();
  if (silentMs <= ALERT_THRESHOLDS.signalLostMinutes * MINUTE) return null;

  const silentMinutes = minutesSince(state.lastPositionAt, ctx.now);
  return {
    type: 'SIGNAL_LOST',
    severity: 'warning',
    message: `No position from ${label(state)} for ${silentMinutes} min`,
    details: { silentMinutes, lastPositionAt: state.lastPositionAt.toISOString() },
  };
};

export const RULES: Rule[] = [runningLate, stoppedTooLong, signalLost];

export function evaluateRules(state: TrainState, ctx: RuleContext): AlertCandidate[] {
  // A finished run going quiet in the depot isn't an incident.
  if (state.runningCurrently === false) return [];
  return RULES.map((rule) => rule(state, ctx)).filter((a): a is AlertCandidate => a !== null);
}
