import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { db } from '../db.js';
import { getAlerts } from '../queries.js';

const alertsQuery = z.object({
  status: z.enum(['open', 'resolved']).default('open'),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

export const alertsRoutes = new Hono().get('/', zValidator('query', alertsQuery), async (c) => {
  const { status, limit } = c.req.valid('query');
  return c.json(await getAlerts(await db(), status, limit));
});
