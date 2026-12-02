import { describe, expect, it } from 'vitest';
import { hasPermission, permissionsForRole } from '../src/authorization/permissions.js';

describe('role permissions', () => {
  it('grants owners the complete permission set', () => {
    expect(permissionsForRole('owner')).toContain('members:manage');
    expect(permissionsForRole('owner')).toContain('audit:read');
  });

  it('keeps technician access operationally limited', () => {
    expect(hasPermission('technician', 'maintenance:write')).toBe(true);
    expect(hasPermission('technician', 'members:manage')).toBe(false);
    expect(hasPermission('technician', 'organization:update')).toBe(false);
  });

  it('keeps viewers read-only', () => {
    expect(hasPermission('viewer', 'fleet:read')).toBe(true);
    expect(hasPermission('viewer', 'fleet:write')).toBe(false);
  });
  it('grants inventory management to maintenance managers but not technicians', () => {
    expect(hasPermission('maintenance_manager', 'inventory:manage')).toBe(true);
    expect(hasPermission('maintenance_manager', 'procurement:manage')).toBe(true);
    expect(hasPermission('technician', 'inventory:read')).toBe(true);
    expect(hasPermission('technician', 'inventory:manage')).toBe(false);
    expect(hasPermission('technician', 'procurement:manage')).toBe(false);
    expect(hasPermission('viewer', 'inventory:manage')).toBe(false);
  });

});
