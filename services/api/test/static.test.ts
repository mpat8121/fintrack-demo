import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

// When CloudFront isn't available, the API Lambda also serves the React build.
function siteDir() {
  const dir = mkdtempSync(join(tmpdir(), 'rail-site-'));
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Rail Network Monitor</title>');
  writeFileSync(join(dir, 'assets', 'index-abc123.js'), 'console.log("app")'.repeat(200));
  writeFileSync(join(dir, 'assets', 'maplibre-gl-worker-abc.mjs'), 'self.onmessage = () => {}');
  return dir;
}

describe('static site serving', () => {
  const app = createApp({ staticDir: siteDir() });

  it('serves index.html at / without long caching', async () => {
    const res = await app.request('/');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/text\/html/);
    expect(res.headers.get('cache-control')).toBe('no-cache');
    expect(await res.text()).toContain('Rail Network Monitor');
  });

  it('serves hashed assets as immutable', async () => {
    const res = await app.request('/assets/index-abc123.js');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/javascript/);
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
  });

  it('serves the map worker as JavaScript', async () => {
    const res = await app.request('/assets/maplibre-gl-worker-abc.mjs');
    expect(res.headers.get('content-type')).toMatch(/javascript/);
  });

  it('gzips responses when the browser accepts it', async () => {
    const res = await app.request('/assets/index-abc123.js', { headers: { 'Accept-Encoding': 'gzip' } });
    expect(res.headers.get('content-encoding')).toBe('gzip');
  });

  it('still routes /api to the API', async () => {
    const res = await app.request('/api/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true });
  });

  it('returns a JSON 404 for unknown API paths, not the site', async () => {
    const res = await app.request('/api/nope');
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toMatch(/json/);
  });

  it('returns 404 for missing static files', async () => {
    expect((await app.request('/assets/missing.js')).status).toBe(404);
  });
});

describe('without a static dir (local dev, or CloudFront in front)', () => {
  it('serves only the API', async () => {
    const app = createApp({});
    expect((await app.request('/')).status).toBe(404);
    expect((await app.request('/api/health')).status).toBe(200);
  });
});
