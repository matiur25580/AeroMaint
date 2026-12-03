import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';

const mocks = vi.hoisted(() => ({
  verifyAccessToken: vi.fn(),
  userFindOne: vi.fn(),
  membershipFindOne: vi.fn(),
  organizationFindOne: vi.fn(),
}));

vi.mock('../src/auth/tokens.js', () => ({ verifyAccessToken: mocks.verifyAccessToken }));
vi.mock('../src/models/user.model.js', () => ({ User: { findOne: mocks.userFindOne } }));
vi.mock('../src/models/membership.model.js', () => ({ Membership: { findOne: mocks.membershipFindOne } }));
vi.mock('../src/models/organization.model.js', () => ({ Organization: { findOne: mocks.organizationFindOne } }));

import { authenticate } from '../src/middleware/authenticate.js';

function query(value: unknown) {
  return {
    select: vi.fn().mockReturnThis(),
    lean: vi.fn().mockResolvedValue(value),
  };
}

function context(authorization = 'Bearer valid-token') {
  return {
    request: { header: vi.fn().mockReturnValue(authorization) } as unknown as Request,
    response: { status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response,
    next: vi.fn(),
  };
}

describe('authenticate middleware error classification', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyAccessToken.mockResolvedValue({
      userId: '507f1f77bcf86cd799439011',
      organizationId: '507f1f77bcf86cd799439012',
      membershipId: '507f1f77bcf86cd799439013',
    });
    mocks.userFindOne.mockReturnValue(query({ _id: '507f1f77bcf86cd799439011' }));
    mocks.membershipFindOne.mockReturnValue(query({
      _id: '507f1f77bcf86cd799439013',
      organizationId: { toString: () => '507f1f77bcf86cd799439012' },
      role: 'owner',
    }));
    mocks.organizationFindOne.mockReturnValue(query({ _id: '507f1f77bcf86cd799439012' }));
  });

  it('returns 401 for an invalid access token', async () => {
    mocks.verifyAccessToken.mockRejectedValue(new Error('signature invalid'));
    const { request, response, next } = context();

    await authenticate(request, response, next);

    expect(response.status).toHaveBeenCalledWith(401);
    expect(response.json).toHaveBeenCalledWith({
      error: { code: 'INVALID_ACCESS_TOKEN', message: 'The access token is invalid or expired.' },
    });
    expect(next).not.toHaveBeenCalled();
  });

  it('forwards database failures to centralized error handling instead of misreporting 401', async () => {
    const databaseError = new Error('MongoDB unavailable');
    mocks.userFindOne.mockReturnValue({
      select: vi.fn().mockReturnValue({ lean: vi.fn().mockRejectedValue(databaseError) }),
    });
    const { request, response, next } = context();

    await authenticate(request, response, next);

    expect(next).toHaveBeenCalledWith(databaseError);
    expect(response.status).not.toHaveBeenCalled();
    expect(response.json).not.toHaveBeenCalled();
  });
});
