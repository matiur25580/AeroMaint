import type { Permission, Role } from '../authorization/permissions.js';

declare global {
  namespace Express {
    interface Request {
      auth?: {
        userId: string;
        organizationId: string;
        membershipId: string;
        role: Role;
        permissions: Permission[];
      };
    }
  }
}

export {};
