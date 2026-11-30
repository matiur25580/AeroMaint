import type { RequestHandler } from 'express';
import { Membership } from '../models/membership.model.js';
import { Organization } from '../models/organization.model.js';
import { User } from '../models/user.model.js';
import { permissionsForRole, type Role } from '../authorization/permissions.js';
import { verifyAccessToken } from '../auth/tokens.js';

export const authenticate: RequestHandler = async (request, response, next) => {
  const authorization = request.header('authorization');
  const [scheme, token] = authorization?.split(' ') ?? [];

  if (scheme !== 'Bearer' || !token) {
    response.status(401).json({ error: { code: 'AUTHENTICATION_REQUIRED', message: 'A valid access token is required.' } });
    return;
  }

  try {
    const claims = await verifyAccessToken(token);
    const [user, membership, organization] = await Promise.all([
      User.findOne({ _id: claims.userId, status: 'active' }).select('_id').lean(),
      Membership.findOne({
        _id: claims.membershipId,
        userId: claims.userId,
        organizationId: claims.organizationId,
        status: 'active',
      }).lean(),
      Organization.findOne({ _id: claims.organizationId, status: 'active' }).select('_id').lean(),
    ]);

    if (!user || !membership || !organization) {
      response.status(401).json({ error: { code: 'SESSION_NOT_ACTIVE', message: 'The user or organization membership is not active.' } });
      return;
    }

    request.auth = {
      userId: String(user._id),
      organizationId: String(membership.organizationId),
      membershipId: String(membership._id),
      role: membership.role as Role,
      permissions: permissionsForRole(membership.role as Role),
    };
    next();
  } catch {
    response.status(401).json({ error: { code: 'INVALID_ACCESS_TOKEN', message: 'The access token is invalid or expired.' } });
  }
};
