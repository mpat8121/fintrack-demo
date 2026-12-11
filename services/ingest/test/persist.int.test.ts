import { describe, expect, it } from 'vitest';
import type { PositionSample } from '@rail/shared';
import { useTestDb } from '../../../test-utils/mongo.js';
import { readCursor, writePositions, writeTrainDetails } from '../src/pipeline/persist.js';
import type { RawTrain } from '../src/digitraffic/types.js';

const db = useTestDb('persist');
const NOW = new Date('2026-12-09T09:00:00Z');

const sample = (iso: string, speedKmh = 100, trainNumber = 1): PositionSample => ({
  trainKey: `2026-12-09:${trainNumber}`,
  trainNumber,
  departureDate: '2026-12-09',
  ts: new Date(iso),
  location: [25, 61],
  speedKmh,
});

const rawTrain = (overrides: Partial<RawTrain> = {}): RawTrain => ({
  trainNumber: 1,
  departureDate: '2026-12-09',
  version: 100,
  trainType: 'IC',
  trainCategory: 'Long-distance',
  operatorShortCode: 'vr',
  runningCurrently: true,
  cancelled: false,
  timeTableRows: [
    { stationShortCode: 'HKI', type: 'DEPARTURE', scheduledTime: '2026-12-09T08:00:00Z', actualTime: '2026-12-09T08:12:00Z', differenceInMinutes: 12, cancelled: false },
  ],
  ...overrides,
});

describe('writePositions', () => {
  it('stores samples and creates the train state', async () => {
    await writePositions(db(), [sample('2026-12-09T08:59:00Z', 80)], NOW);

    expect(await db().positions.countDocuments()).toBe(1);
    expect(await db().trainState.findOne({ _id: '2026-12-09:1' })).toMatchObject({
      trainKey: '2026-12-09:1',
      trainNumber: 1,
      speedKmh: 80,
      lastPositionAt: new Date('2026-12-09T08:59:00Z'),
      lastIngestedAt: NOW,
      stoppedSince: null,
      delayMinutes: null,
      runningCurrently: null,
    });
  });

  it('uses the latest sample per train for state', async () => {
    await writePositions(db(), [sample('2026-12-09T08:59:30Z', 90), sample('2026-12-09T08:59:00Z', 50)], NOW);
    const state = await db().trainState.findOne({ _id: '2026-12-09:1' });
    expect(state?.speedKmh).toBe(90);
    expect(await db().positions.countDocuments()).toBe(2);
  });

  it('never moves state backwards when an older sample arrives', async () => {
    await writePositions(db(), [sample('2026-12-09T08:59:00Z', 100)], NOW);
    await writePositions(db(), [sample('2026-12-09T08:58:00Z', 10)], NOW);

    const state = await db().trainState.findOne({ _id: '2026-12-09:1' });
    expect(state?.lastPositionAt).toEqual(new Date('2026-12-09T08:59:00Z'));
    expect(state?.speedKmh).toBe(100);
  });

  it('sets stoppedSince when the train stops and keeps it while stopped', async () => {
    await writePositions(db(), [sample('2026-12-09T08:50:00Z', 0)], NOW);
    await writePositions(db(), [sample('2026-12-09T08:51:00Z', 0)], NOW);
    const state = await db().trainState.findOne({ _id: '2026-12-09:1' });
    expect(state?.stoppedSince).toEqual(new Date('2026-12-09T08:50:00Z'));
  });

  it('clears stoppedSince when the train moves again', async () => {
    await writePositions(db(), [sample('2026-12-09T08:50:00Z', 0)], NOW);
    await writePositions(db(), [sample('2026-12-09T08:51:00Z', 30)], NOW);
    const state = await db().trainState.findOne({ _id: '2026-12-09:1' });
    expect(state?.stoppedSince).toBeNull();
  });

  it('keeps delay data already written by the timetable feed', async () => {
    await writeTrainDetails(db(), [rawTrain()], NOW);
    await writePositions(db(), [sample('2026-12-09T08:59:00Z')], NOW);
    const state = await db().trainState.findOne({ _id: '2026-12-09:1' });
    expect(state).toMatchObject({ delayMinutes: 12, trainType: 'IC', speedKmh: 100 });
  });

  it('does nothing for an empty batch', async () => {
    await writePositions(db(), [], NOW);
    expect(await db().trainState.countDocuments()).toBe(0);
  });
});

describe('writeTrainDetails', () => {
  it('records delay, type, operator and running flag', async () => {
    await writeTrainDetails(db(), [rawTrain()], NOW);
    expect(await db().trainState.findOne({ _id: '2026-12-09:1' })).toMatchObject({
      trainNumber: 1,
      departureDate: '2026-12-09',
      trainType: 'IC',
      operator: 'vr',
      delayMinutes: 12,
      delayUpdatedAt: NOW,
      runningCurrently: true,
    });
  });

  it('advances the cursor to the highest version seen', async () => {
    await writeTrainDetails(db(), [rawTrain({ version: 100 }), rawTrain({ trainNumber: 2, version: 250 })], NOW);
    expect(await readCursor(db(), 'live-trains')).toBe(250);
  });

  it('never moves the cursor backwards', async () => {
    await writeTrainDetails(db(), [rawTrain({ version: 300 })], NOW);
    await writeTrainDetails(db(), [rawTrain({ version: 200 })], NOW);
    expect(await readCursor(db(), 'live-trains')).toBe(300);
  });

  it('does not touch the cursor for an empty batch', async () => {
    await writeTrainDetails(db(), [], NOW);
    expect(await readCursor(db(), 'live-trains')).toBe(0);
  });
});
