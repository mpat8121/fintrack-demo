import { describe, expect, it } from 'vitest';
import { app } from '../src/app.js';

// Hono apps can be exercised in-process with app.request(): no server, no Lambda.
describe('api routes', () => {
  it('GET /api/health', async () => {
    const res = await app.request('/api/health');
    expect(res.status).toBe(200);
  });

  it('rejects a malformed trainKey', async () => {
    const res = await app.request('/api/trains/not-a-key/speed');
    expect(res.status).toBe(400);
  });

  it.todo('GET /api/trains/:trainKey/speed returns ≤ maxPoints points (needs a test DB or mocked queries)');
});
