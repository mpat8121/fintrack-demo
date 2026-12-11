/**
 * Lambda entry point, triggered by an EventBridge schedule: rate(1 minute).
 *
 * EventBridge's minimum interval is 1 minute, so for 30s freshness we poll
 * `pollsPerInvocation` times inside one invocation, sleeping between polls.
 * Reserved concurrency = 1 in the CDK stack means invocations never overlap.
 */
import type { ScheduledHandler } from 'aws-lambda';
import { config } from './config.js';
import { runPoll } from './run-poll.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const handler: ScheduledHandler = async (event) => {
  for (let i = 0; i < config.pollsPerInvocation; i++) {
    if (i > 0) await sleep(config.pollIntervalMs);
    try {
      const stats = await runPoll();
      // Structured log line: CloudWatch Logs Insights can query these fields directly.
      console.log(JSON.stringify({ msg: 'poll.ok', poll: i, scheduledAt: event.time, ...stats }));
    } catch (err) {
      console.error(JSON.stringify({ msg: 'poll.failed', poll: i, error: String(err) }));
      // Don't throw: one bad poll shouldn't skip the next; the next tick catches up
      // (positions/latest is a snapshot, live-trains resumes from the stored cursor).
    }
  }
};
