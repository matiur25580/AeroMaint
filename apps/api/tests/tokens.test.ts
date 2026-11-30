import { describe, expect, it } from 'vitest';
import { createRefreshToken, hashRefreshToken, signAccessToken, verifyAccessToken } from '../src/auth/tokens.js';

describe('session tokens', () => {
  it('issues verifiable access tokens bound to one organization membership', async () => {
    const claims = { userId: '507f1f77bcf86cd799439011', organizationId: '507f1f77bcf86cd799439012', membershipId: '507f1f77bcf86cd799439013' };
    const token = await signAccessToken(claims);
    await expect(verifyAccessToken(token)).resolves.toEqual(claims);
  });

  it('creates opaque refresh tokens and deterministic one-way hashes', () => {
    const token = createRefreshToken();
    expect(token.length).toBeGreaterThan(40);
    expect(hashRefreshToken(token)).toBe(hashRefreshToken(token));
    expect(hashRefreshToken(token)).not.toBe(token);
  });
});
