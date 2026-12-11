import { describe, expect, it } from 'vitest';
import type { AlertDoc, TrainStateDoc } from '@rail/db';
import { useTestDb } from '../../../test-utils/mongo.js';
import { getAlerts, getLiveTrains, getSpeedSeries } from '../src/queries.js';

const db = useTestDb('api');
const NOW = new Date('2026-12-09T09:00:00Z');
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000);

const trainState = (trainNumber: number, lastPositionAt: Date, overrides: Partial<TrainStateDoc> = {}): TrainStateDoc => ({
  _id: `2026-12-09:${trainNumber}`,
  trainKey: `2026-12-09:${trainNumber}`,
  trainNumber,
  departureDate: '2026-12-09',
  trainType: 'IC',
  location: [25, 61],
  speedKmh: 100,
  lastPositionAt,
  lastIngestedAt: lastPositionAt,
  stoppedSince: null,
  delayMinutes: 3,
  delayUpdatedAt: lastPositionAt,
  runningCurrently: true,
  ...overrides,
});

const alert = (trainNumber: number, openedAt: Date, status: 'open' | 'resolved' = 'open'): AlertDoc => ({
  _id: `RUNNING_LATE:2026-12-09:${trainNumber}:${openedAt.toISOString()}`,
  type: 'RUNNING_LATE',
  severity: 'warning',
  status,
  trainKey: `2026-12-09:${trainNumber}`,
  trainNumber,
  trainType: 'IC',
  departureDate: '2026-12-09',
  message: `IC ${trainNumber} running 12 min late`,
  openedAt,
  lastSeenAt: openedAt,
  resolvedAt: status === 'resolved' ? NOW : null,
  details: { delayMinutes: 12 },
});

describe('getLiveTrains', () => {
  it('returns recently seen trains as DTOs with their open alert count', async () => {
    await db().trainState.insertMany([
      trainState(1, minutesAgo(1)),
      trainState(2, minutesAgo(30)), // stale
    ]);
    // Timetable-only doc (written by writeTrainDetails before any position arrives): deliberately partial
    await db().trainState.insertOne({ _id: '2026-12-09:3', trainNumber: 3 } as unknown as TrainStateDoc);
    await db().alerts.insertMany([alert(1, minutesAgo(5)), alert(1, minutesAgo(60), 'resolved')]);

    const res = await getLiveTrains(db(), NOW);

    expect(res.generatedAt).toBe(NOW.toISOString());
    expect(res.trains).toEqual([
      {
        trainKey: '2026-12-09:1',
        trainNumber: 1,
        departureDate: '2026-12-09',
        trainType: 'IC',
        location: [25, 61],
        speedKmh: 100,
        delayMinutes: 3,
        lastPositionAt: minutesAgo(1).toISOString(),
        openAlertCount: 1,
      },
    ]);
  });
});

describe('getSpeedSeries', () => {
  async function insertSamples(trainNumber: number, count: number, startMinutesAgo: number) {
    const start = minutesAgo(startMinutesAgo).getTime();
    await db().positions.insertMany(
      Array.from({ length: count }, (_, i) => ({
        ts: new Date(start + i * 5_000),
        meta: { trainKey: `2026-12-09:${trainNumber}` as const, trainNumber, departureDate: '2026-12-09' },
        location: { type: 'Point' as const, coordinates: [25, 61] as [number, number] },
        speedKmh: i % 120,
      })),
    );
  }

  it('returns one train\'s points in range, sorted by time, without downsampling when small', async () => {
    await insertSamples(1, 10, 10);
    await insertSamples(2, 10, 10);

    const res = await getSpeedSeries(db(), '2026-12-09:1', minutesAgo(60), NOW, 500);

    expect(res).toMatchObject({ trainKey: '2026-12-09:1', rawCount: 10, returnedCount: 10, algorithm: 'none' });
    expect(res.points[0]).toEqual([minutesAgo(10).getTime(), 0]);
    expect(res.points.map(([t]) => t)).toEqual([...res.points.map(([t]) => t)].sort((a, b) => a - b));
  });

  it('excludes points outside the requested range', async () => {
    await insertSamples(1, 10, 120);
    const res = await getSpeedSeries(db(), '2026-12-09:1', minutesAgo(60), NOW, 500);
    expect(res.rawCount).toBe(0);
    expect(res.points).toEqual([]);
  });

  it('downsamples with LTTB above maxPoints', async () => {
    await insertSamples(1, 2_000, 200);
    const res = await getSpeedSeries(db(), '2026-12-09:1', minutesAgo(240), NOW, 100);
    expect(res).toMatchObject({ rawCount: 2_000, returnedCount: 100, algorithm: 'lttb' });
    expect(res.points).toHaveLength(100);
  });
});

describe('getAlerts', () => {
  it('returns alerts of the requested status, newest first, as DTOs', async () => {
    await db().alerts.insertMany([
      alert(1, minutesAgo(20)),
      alert(2, minutesAgo(5)),
      alert(3, minutesAgo(1), 'resolved'),
    ]);

    const res = await getAlerts(db(), 'open', 100);

    expect(res.alerts.map((a) => a.trainNumber)).toEqual([2, 1]);
    expect(res.alerts[0]).toEqual({
      id: `RUNNING_LATE:2026-12-09:2:${minutesAgo(5).toISOString()}`,
      type: 'RUNNING_LATE',
      severity: 'warning',
      status: 'open',
      trainKey: '2026-12-09:2',
      trainNumber: 2,
      trainType: 'IC',
      message: 'IC 2 running 12 min late',
      openedAt: minutesAgo(5).toISOString(),
      lastSeenAt: minutesAgo(5).toISOString(),
      resolvedAt: null,
      details: { delayMinutes: 12 },
    });
  });

  it('respects the limit', async () => {
    await db().alerts.insertMany([alert(1, minutesAgo(3)), alert(2, minutesAgo(2)), alert(3, minutesAgo(1))]);
    expect((await getAlerts(db(), 'open', 2)).alerts).toHaveLength(2);
  });
});
