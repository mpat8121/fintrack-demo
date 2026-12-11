/**
 * The HTTP app. Runtime-agnostic: handler.ts adapts it to Lambda, local.ts to Node.
 *
 *   GET /api/health
 *   GET /api/trains                               live map: trains seen in the last N minutes
 *   GET /api/trains/:trainKey/speed?from&to&maxPoints   speed chart, downsampled server-side
 *   GET /api/alerts?status=open|resolved&limit
 *
 * With `staticDir` set, it also serves the React build at / (same origin as /api, so no CORS).
 * That's the fallback for when CloudFront isn't available (see infra `useCloudFront`); in
 * production, CloudFront + S3 would serve the site and cache it at the edge instead.
 */
import { Hono, type Context, type Next } from 'hono';
import { compress } from 'hono/compress';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { serveStatic } from '@hono/node-server/serve-static';
import { alertsRoutes } from './routes/alerts.js';
import { trainsRoutes } from './routes/trains.js';

function createApi() {
  const api = new Hono();
  // Same origin in every setup we run (Vite proxy locally, Lambda-served or CloudFront in AWS),
  // so CORS is only a fallback. Lock `origin` down to the real domain before anything goes public.
  api.use('*', cors({ origin: '*' }));
  api.get('/health', (c) => c.json({ ok: true, at: new Date().toISOString() }));
  api.route('/trains', trainsRoutes);
  api.route('/alerts', alertsRoutes);
  // A mounted sub-app's notFound() isn't used by the parent, so catch the rest explicitly:
  // unknown /api paths must get JSON, never the website.
  api.all('*', (c) => c.json({ error: 'Not found' }, 404));
  api.onError((err, c) => {
    console.error(JSON.stringify({ msg: 'api.error', path: c.req.path, error: String(err) }));
    return c.json({ error: 'Internal error' }, 500);
  });
  return api;
}

export interface AppOptions {
  /** Absolute path of the web build to serve at /. Omit to serve the API only. */
  staticDir?: string;
}

export function createApp({ staticDir }: AppOptions = {}) {
  const app = new Hono();
  app.use('*', logger());
  app.route('/api', createApi());

  if (staticDir) {
    // Vite fingerprints everything under /assets, so it can be cached forever;
    // index.html must always be revalidated so a deploy is picked up immediately.
    const cacheFor = (value: string) => async (c: Context, next: Next) => {
      await next();
      if (c.res.status === 200) c.header('Cache-Control', value); // set after serveStatic builds its response
    };
    app.use('*', compress());
    app.use('/assets/*', cacheFor('public, max-age=31536000, immutable'), serveStatic({ root: staticDir }));
    app.get('/', cacheFor('no-cache'), serveStatic({ root: staticDir, path: 'index.html' }));
  }

  return app;
}

export const app = createApp({ staticDir: process.env.STATIC_DIR });

export type AppType = typeof app;
