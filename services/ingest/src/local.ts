/**
 * Local runner: same runPoll() as the Lambda, on a setInterval.
 *   npm run dev:ingest            → poll forever
 *   npm run once -w @rail/ingest  → one poll, then exit
 */
import { closeClient, ensureIndexes, getDb } from '@rail/db';
import { config } from './config.js';
import { runPoll } from './run-poll.js';

await ensureIndexes(await getDb());

async function tick() {
  try {
    console.log(await runPoll());
  } catch (err) {
    console.error('poll failed', err);
  }
}

if (process.argv.includes('--once')) {
  await tick();
  await closeClient();
} else {
  await tick();
  setInterval(tick, config.pollIntervalMs);
}
