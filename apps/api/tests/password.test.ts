import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../src/auth/password.js';

describe('password hashing', () => {
  it('verifies the original password without storing plaintext', async () => {
    const password = 'AeroMaint-Strong-Password-2026';
    const hash = await hashPassword(password);
    expect(hash).not.toContain(password);
    expect(await verifyPassword(password, hash)).toBe(true);
    expect(await verifyPassword('incorrect-password', hash)).toBe(false);
  });

  it('rejects malformed hashes safely', async () => {
    expect(await verifyPassword('anything', 'not-a-hash')).toBe(false);
  });
});
