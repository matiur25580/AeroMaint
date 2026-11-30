import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { hashPassword } from '../src/auth/password.js';
import { signAccessToken } from '../src/auth/tokens.js';
import { env } from '../src/config/env.js';
import { Membership } from '../src/models/membership.model.js';
import { Organization } from '../src/models/organization.model.js';
import { RefreshSession } from '../src/models/refresh-session.model.js';
import { User } from '../src/models/user.model.js';
import { app } from '../src/app.js';

interface RegisteredSession {
  accessToken: string;
  refreshCookie: string;
  userId: string;
  organizationId: string;
}

function refreshCookieFrom(response: { headers: { 'set-cookie'?: string[] | string } }): string {
  const cookies = response.headers['set-cookie'];
  const cookie = Array.isArray(cookies)
    ? cookies.find((value) => value.startsWith('aeromaint_refresh='))
    : cookies?.startsWith('aeromaint_refresh=') ? cookies : undefined;
  if (!cookie) throw new Error('Refresh cookie was not returned.');
  return cookie.split(';')[0] ?? '';
}

async function registerAccount(email: string, organizationName: string): Promise<RegisteredSession> {
  const response = await request(app)
    .post('/api/v1/auth/register')
    .set('Origin', env.CORS_ORIGIN)
    .send({
      name: 'Test Maintainer',
      email,
      password: 'AeroMaint-Integration-Password-2026',
      organizationName,
    });

  expect(response.status).toBe(200);
  return {
    accessToken: response.body.data.accessToken as string,
    refreshCookie: refreshCookieFrom(response),
    userId: response.body.data.user.id as string,
    organizationId: response.body.data.organization.id as string,
  };
}

describe('identity and organization tenancy integration', () => {
  beforeAll(async () => {
    await mongoose.connect(env.MONGODB_URI);
    await Promise.all([User.init(), Organization.init(), Membership.init(), RefreshSession.init()]);
  });

  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({})));
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  it('registers an organization owner and returns an authenticated profile', async () => {
    const session = await registerAccount('owner@aeromaint.test', 'Northwind MRO');
    const profile = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer ' + session.accessToken)
      .expect(200);

    expect(profile.body.data.user.email).toBe('owner@aeromaint.test');
    expect(profile.body.data.organization.id).toBe(session.organizationId);
    expect(profile.body.data.role).toBe('owner');
    expect(profile.body.data.permissions).toContain('members:manage');

    const storedUser = await User.findById(session.userId).select('+passwordHash');
    expect(storedUser?.passwordHash).not.toContain('AeroMaint-Integration-Password-2026');
  });

  it('rotates refresh tokens and revokes the complete family after replay', async () => {
    const session = await registerAccount('rotation@aeromaint.test', 'Rotation MRO');

    const rotated = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', env.CORS_ORIGIN)
      .set('Cookie', session.refreshCookie)
      .expect(200);

    const replacementCookie = refreshCookieFrom(rotated);
    expect(replacementCookie).not.toBe(session.refreshCookie);

    await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', env.CORS_ORIGIN)
      .set('Cookie', session.refreshCookie)
      .expect(401);

    await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', env.CORS_ORIGIN)
      .set('Cookie', replacementCookie)
      .expect(401);
  });

  it('revokes the current refresh session on logout', async () => {
    const session = await registerAccount('logout@aeromaint.test', 'Logout MRO');

    await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', env.CORS_ORIGIN)
      .set('Cookie', session.refreshCookie)
      .expect(200);

    await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', env.CORS_ORIGIN)
      .set('Cookie', session.refreshCookie)
      .expect(401);
  });

  it('rejects a token whose organization claim does not match its membership', async () => {
    const session = await registerAccount('tenant@aeromaint.test', 'Primary MRO');
    const otherOrganization = await Organization.create({ name: 'Other MRO', slug: 'other-mro' });
    const otherMembership = await Membership.create({
      organizationId: otherOrganization._id,
      userId: session.userId,
      role: 'viewer',
      status: 'active',
    });
    const originalMembership = await Membership.findOne({
      organizationId: session.organizationId,
      userId: session.userId,
    });

    const mismatchedToken = await signAccessToken({
      userId: session.userId,
      organizationId: String(otherOrganization._id),
      membershipId: String(originalMembership?._id),
    });

    await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer ' + mismatchedToken)
      .expect(401);

    const validOtherTenantToken = await signAccessToken({
      userId: session.userId,
      organizationId: String(otherOrganization._id),
      membershipId: String(otherMembership._id),
    });

    const otherProfile = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer ' + validOtherTenantToken)
      .expect(200);

    expect(otherProfile.body.data.organization.id).toBe(String(otherOrganization._id));
  });

  it('switches only to an active membership and rotates the refresh session', async () => {
    const session = await registerAccount('switch@aeromaint.test', 'First MRO');
    const secondOrganization = await Organization.create({ name: 'Second MRO', slug: 'second-mro' });
    await Membership.create({
      organizationId: secondOrganization._id,
      userId: session.userId,
      role: 'maintenance_manager',
      status: 'active',
    });

    const switched = await request(app)
      .post('/api/v1/auth/switch-organization')
      .set('Origin', env.CORS_ORIGIN)
      .set('Authorization', 'Bearer ' + session.accessToken)
      .set('Cookie', session.refreshCookie)
      .send({ organizationId: String(secondOrganization._id) })
      .expect(200);

    const nextProfile = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer ' + (switched.body.data.accessToken as string))
      .expect(200);

    expect(nextProfile.body.data.organization.id).toBe(String(secondOrganization._id));
    expect(nextProfile.body.data.role).toBe('maintenance_manager');
    expect(refreshCookieFrom(switched)).not.toBe(session.refreshCookie);
  });

  it('allows owners to add an existing account but denies member administration to technicians', async () => {
    const owner = await registerAccount('admin@aeromaint.test', 'Member Admin MRO');
    const technician = await User.create({
      name: 'Technician User',
      email: 'technician@aeromaint.test',
      passwordHash: await hashPassword('Technician-Integration-Password-2026'),
    });

    const added = await request(app)
      .post('/api/v1/organizations/members')
      .set('Authorization', 'Bearer ' + owner.accessToken)
      .send({ email: technician.email, role: 'technician' })
      .expect(201);

    expect(added.body.data.role).toBe('technician');

    const technicianMembership = await Membership.findById(added.body.data.id as string);
    const technicianToken = await signAccessToken({
      userId: String(technician._id),
      organizationId: owner.organizationId,
      membershipId: String(technicianMembership?._id),
    });

    await request(app)
      .get('/api/v1/organizations/members')
      .set('Authorization', 'Bearer ' + technicianToken)
      .expect(403);

    const ownerMembers = await request(app)
      .get('/api/v1/organizations/members')
      .set('Authorization', 'Bearer ' + owner.accessToken)
      .expect(200);

    expect(ownerMembers.body.data).toHaveLength(2);
  });
});
