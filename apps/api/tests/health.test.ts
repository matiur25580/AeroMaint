import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';

describe('GET /api/v1/health', () => {
  it('returns the API liveness payload', async () => {
    const response = await request(app).get('/api/v1/health');
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({ status: 'ok', service: 'aeromaint-api' });
    expect(response.body.data.timestamp).toEqual(expect.any(String));
  });
});

describe('unknown routes', () => {
  it('returns a consistent 404 response', async () => {
    const response = await request(app).get('/api/v1/does-not-exist');
    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('ROUTE_NOT_FOUND');
  });
});
