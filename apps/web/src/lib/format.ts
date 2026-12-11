export const trainLabel = (t: { trainType?: string; trainNumber: number }) =>
  `${t.trainType ?? 'Train'} ${t.trainNumber}`;

export function formatDelay(minutes: number | null): string {
  if (minutes === null) return 'Delay unknown';
  if (minutes === 0) return 'On time';
  return minutes > 0 ? `${minutes} min late` : `${-minutes} min early`;
}

/** Human duration between `from` and `now`: "under a minute", "7 min", "1 h 5 min". */
export function formatDuration(from: Date, now: Date): string {
  const totalMinutes = Math.floor((now.getTime() - from.getTime()) / 60_000);
  if (totalMinutes < 1) return 'under a minute';
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} min`;
  return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
}

export const formatClock = (d: Date) =>
  d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
