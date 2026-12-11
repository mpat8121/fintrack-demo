/**
 * Turn rule results into alert lifecycle changes: open → (still open) → resolved.
 *
 *  condition holds, no open alert   → open a new alert
 *  condition holds, open alert      → refresh it (lastSeenAt, message, details)
 *  condition gone,  open alert      → resolve it (also when the train is no longer tracked)
 *
 * planAlertChanges is pure (unit-tested); reconcileAlerts applies the plan.
 * The partial unique index (one open alert per type+train) makes opening safe to retry:
 * a duplicate insert fails with E11000 and is treated as "already open".
 */
import { MongoBulkWriteError } from 'mongodb';
import { isDuplicateKeyOnly, type AlertDoc, type Collections } from '@rail/db';
import type { TrainState } from '@rail/shared';
import { evaluateRules, type AlertCandidate, type RuleContext } from './rules.js';

export interface AlertPlan {
  open: AlertDoc[];
  refresh: {
    id: string;
    severity: AlertDoc['severity'];
    message: string;
    details: Record<string, unknown>;
    trainType: string | undefined;
  }[];
  resolve: string[];
}

const conditionKey = (type: string, trainKey: string) => `${type}|${trainKey}`;

export function planAlertChanges(states: TrainState[], openAlerts: AlertDoc[], ctx: RuleContext): AlertPlan {
  const existing = new Map(openAlerts.map((a) => [conditionKey(a.type, a.trainKey), a]));
  const stillHolding = new Set<string>();
  const plan: AlertPlan = { open: [], refresh: [], resolve: [] };

  for (const state of states) {
    for (const candidate of evaluateRules(state, ctx)) {
      const key = conditionKey(candidate.type, state.trainKey);
      stillHolding.add(key);
      const current = existing.get(key);
      if (current) {
        plan.refresh.push({
          id: current._id,
          severity: candidate.severity,
          message: candidate.message,
          details: candidate.details,
          trainType: state.trainType,
        });
      } else {
        plan.open.push(newAlert(state, candidate, ctx.now));
      }
    }
  }

  for (const [key, alert] of existing) {
    if (!stillHolding.has(key)) plan.resolve.push(alert._id);
  }

  return plan;
}

function newAlert(state: TrainState, c: AlertCandidate, now: Date): AlertDoc {
  return {
    _id: `${c.type}:${state.trainKey}:${now.toISOString()}`,
    type: c.type,
    severity: c.severity,
    status: 'open',
    trainKey: state.trainKey,
    trainNumber: state.trainNumber,
    trainType: state.trainType,
    departureDate: state.departureDate,
    message: c.message,
    openedAt: now,
    lastSeenAt: now,
    resolvedAt: null,
    details: c.details,
  };
}

async function insertOpenAlerts(c: Collections, docs: AlertDoc[]): Promise<number> {
  if (docs.length === 0) return 0;
  try {
    return (await c.alerts.insertMany(docs, { ordered: false })).insertedCount;
  } catch (err) {
    if (err instanceof MongoBulkWriteError && isDuplicateKeyOnly(err)) return err.result.insertedCount;
    throw err;
  }
}

export async function reconcileAlerts(
  c: Collections,
  states: TrainState[],
  ctx: RuleContext,
): Promise<{ opened: number; updated: number; resolved: number }> {
  // Open alerts are few (tens), so load them all: that's also how vanished trains get resolved.
  const openAlerts = await c.alerts.find({ status: 'open' }).toArray();
  const plan = planAlertChanges(states, openAlerts, ctx);

  const opened = await insertOpenAlerts(c, plan.open);

  let updated = 0;
  if (plan.refresh.length > 0) {
    const res = await c.alerts.bulkWrite(
      plan.refresh.map((r) => ({
        updateOne: {
          filter: { _id: r.id, status: 'open' as const },
          update: {
            $set: { lastSeenAt: ctx.now, severity: r.severity, message: r.message, details: r.details, trainType: r.trainType },
          },
        },
      })),
      { ordered: false },
    );
    updated = res.matchedCount;
  }

  let resolved = 0;
  if (plan.resolve.length > 0) {
    const res = await c.alerts.updateMany(
      { _id: { $in: plan.resolve }, status: 'open' },
      { $set: { status: 'resolved', resolvedAt: ctx.now } },
    );
    resolved = res.modifiedCount;
  }

  return { opened, updated, resolved };
}
