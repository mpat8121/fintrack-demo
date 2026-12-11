import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { API_DEFAULTS, parseTrainKey, type TrainKey } from '@rail/shared';
import { db } from '../db.js';
import { getLiveTrains, getSpeedSeries } from '../queries.js';

const speedQuery = z.object({
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
  maxPoints: z.coerce.number().int().min(10).max(5_000).default(API_DEFAULTS.speedMaxPoints),
});

export const trainsRoutes = new Hono()
  .get('/', async (c) => {
    // Short cache: the data only changes every 30s, so CloudFront/browser can absorb repeat hits.
    c.header('Cache-Control', 'public, max-age=10');
    return c.json(await getLiveTrains(await db(), new Date()));
  })
  .get('/:trainKey/speed', zValidator('query', speedQuery), async (c) => {
    const trainKey = c.req.param('trainKey') as TrainKey;
    try {
      parseTrainKey(trainKey);
    } catch {
      return c.json({ error: 'trainKey must be YYYY-MM-DD:number' }, 400);
    }
    const { from, to, maxPoints } = c.req.valid('query');
    const toDate = to ? new Date(to) : new Date();
    const fromDate = from ? new Date(from) : new Date(toDate.getTime() - API_DEFAULTS.speedWindowHours * 3_600_000);
    return c.json(await getSpeedSeries(await db(), trainKey, fromDate, toDate, maxPoints));
  });
