/**
 * Derive "how late is this train right now" from its timetable.
 */
import type { RawTrain } from '../digitraffic/types.js';

/**
 * differenceInMinutes of the most recent row the train has actually passed (has an actualTime).
 * null if the train hasn't departed yet or is cancelled. Rows are in route order, so we scan
 * from the end. Future rows only carry estimates, which we ignore here.
 */
export function currentDelayMinutes(train: RawTrain): number | null {
  if (train.cancelled) return null;
  const rows = train.timeTableRows;
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i]!;
    if (row.cancelled || !row.actualTime) continue;
    return row.differenceInMinutes ?? null;
  }
  return null;
}
