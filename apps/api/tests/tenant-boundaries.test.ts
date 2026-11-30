import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { Membership } from '../src/models/membership.model.js';

describe('tenant and authorization boundaries', () => {
  it('rejects malformed bearer tokens before attempting database access', async () => {
    const response = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer not-a-valid-jwt');
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('INVALID_ACCESS_TOKEN');
  });

  it('enforces a unique membership per organization and user pair', () => {
    const indexes = Membership.schema.indexes();
    expect(indexes).toContainEqual([
      { organizationId: 1, userId: 1 },
      { unique: true, background: true },
    ]);
  });
});
