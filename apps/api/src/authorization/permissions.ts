export const ROLES = ['owner', 'admin', 'maintenance_manager', 'technician', 'viewer'] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  'organization:read',
  'organization:update',
  'members:read',
  'members:manage',
  'fleet:read',
  'fleet:write',
  'maintenance:read',
  'maintenance:write',
  'maintenance:planning:manage',
  'audit:read',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  owner: PERMISSIONS,
  admin: PERMISSIONS.filter((permission) => permission !== 'organization:update'),
  maintenance_manager: [
    'organization:read',
    'members:read',
    'fleet:read',
    'fleet:write',
    'maintenance:read',
    'maintenance:write',
    'maintenance:planning:manage',
    'audit:read',
  ],
  technician: ['organization:read', 'fleet:read', 'maintenance:read', 'maintenance:write'],
  viewer: ['organization:read', 'fleet:read', 'maintenance:read'],
};

export function permissionsForRole(role: Role): Permission[] {
  return [...ROLE_PERMISSIONS[role]];
}

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
