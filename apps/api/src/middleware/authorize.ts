import type { RequestHandler } from 'express';
import type { Permission } from '../authorization/permissions.js';
import { hasPermission } from '../authorization/permissions.js';

export function requirePermission(permission: Permission): RequestHandler {
  return (request, response, next) => {
    if (!request.auth) {
      response.status(401).json({ error: { code: 'AUTHENTICATION_REQUIRED', message: 'Sign in is required.' } });
      return;
    }

    if (!hasPermission(request.auth.role, permission)) {
      response.status(403).json({ error: { code: 'FORBIDDEN', message: 'You do not have permission to perform this action.' } });
      return;
    }

    next();
  };
}
