import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { env } from '../src/config/env.js';
import { app } from '../src/app.js';
import { Aircraft } from '../src/models/aircraft.model.js';
import { Component } from '../src/models/component.model.js';
import { Membership } from '../src/models/membership.model.js';
import { Organization } from '../src/models/organization.model.js';
import { RefreshSession } from '../src/models/refresh-session.model.js';
import { User } from '../src/models/user.model.js';
import { signAccessToken } from '../src/auth/tokens.js';

interface Session {
  accessToken: string;
  userId: string;
  organizationId: string;
}

async function register(email: string, organizationName: string): Promise<Session> {
  const response = await request(app)
    .post('/api/v1/auth/register')
    .set('Origin', env.CORS_ORIGIN)
    .send({
      name: 'Fleet Test User',
      email,
      password: 'AeroMaint-Fleet-Integration-Password-2026',
      organizationName,
    })
    .expect(200);
  return {
    accessToken: response.body.data.accessToken as string,
    userId: response.body.data.user.id as string,
    organizationId: response.body.data.organization.id as string,
  };
}

function auth(token: string) {
  return { Authorization: 'Bearer ' + token };
}

const aircraftPayload = {
  tailNumber: 'N-482AM',
  serialNumber: 'AC-SN-482',
  manufacturer: 'Airbus',
  model: 'A320-200',
  aircraftType: 'Narrow-body',
  manufactureYear: 2018,
  totalAirframeHours: 12450.5,
  totalCycles: 6320,
  baseLocation: 'Kolkata',
};

const componentPayload = {
  partNumber: 'PUMP-900',
  serialNumber: 'PUMP-SN-001',
  manufacturer: 'Aero Components',
  description: 'Hydraulic pump assembly',
  category: 'Hydraulic',
  position: 'ENG-1 / BAY-A',
  timeSinceNewHours: 420,
  cyclesSinceNew: 180,
};

describe('tenant-scoped aircraft and component registry', () => {
  beforeAll(async () => {
    await mongoose.connect(env.MONGODB_URI, { dbName: 'aeromaint_fleet_test' });
    await Promise.all([
      User.init(), Organization.init(), Membership.init(), RefreshSession.init(),
      Aircraft.init(), Component.init(),
    ]);
  });

  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({})));
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  it('creates, searches, filters, paginates, updates, and retires aircraft records', async () => {
    const owner = await register('fleet-owner@aeromaint.test', 'Fleet Operations');
    const created = await request(app)
      .post('/api/v1/fleet/aircraft')
      .set(auth(owner.accessToken))
      .send(aircraftPayload)
      .expect(201);

    const aircraftId = created.body.data.id as string;
    expect(created.body.data.tailNumber).toBe('N-482AM');
    expect(created.body.data.organizationId).toBeUndefined();

    await request(app)
      .post('/api/v1/fleet/aircraft')
      .set(auth(owner.accessToken))
      .send({ ...aircraftPayload, serialNumber: 'AC-SN-DUP' })
      .expect(409);

    const searched = await request(app)
      .get('/api/v1/fleet/aircraft?search=482AM&status=active&page=1&limit=1')
      .set(auth(owner.accessToken))
      .expect(200);
    expect(searched.body.data).toHaveLength(1);
    expect(searched.body.meta).toMatchObject({ page: 1, limit: 1, total: 1, pages: 1 });

    await request(app)
      .patch('/api/v1/fleet/aircraft/' + aircraftId)
      .set(auth(owner.accessToken))
      .send({ status: 'maintenance', totalAirframeHours: 12480 })
      .expect(200)
      .expect((response) => {
        expect(response.body.data.status).toBe('maintenance');
        expect(response.body.data.totalAirframeHours).toBe(12480);
      });

    await request(app)
      .delete('/api/v1/fleet/aircraft/' + aircraftId)
      .set(auth(owner.accessToken))
      .expect(200)
      .expect((response) => expect(response.body.data.status).toBe('retired'));
  });

  it('prevents cross-tenant aircraft reads, updates, and duplicate identity collisions', async () => {
    const tenantA = await register('tenant-a@aeromaint.test', 'Tenant A MRO');
    const tenantB = await register('tenant-b@aeromaint.test', 'Tenant B MRO');
    const created = await request(app)
      .post('/api/v1/fleet/aircraft')
      .set(auth(tenantA.accessToken))
      .send(aircraftPayload)
      .expect(201);
    const aircraftId = created.body.data.id as string;

    await request(app).get('/api/v1/fleet/aircraft/' + aircraftId).set(auth(tenantB.accessToken)).expect(404);
    await request(app).patch('/api/v1/fleet/aircraft/' + aircraftId).set(auth(tenantB.accessToken)).send({ model: 'Changed' }).expect(404);

    const tenantBList = await request(app).get('/api/v1/fleet/aircraft').set(auth(tenantB.accessToken)).expect(200);
    expect(tenantBList.body.meta.total).toBe(0);

    const sameTailOtherTenant = await request(app)
      .post('/api/v1/fleet/aircraft')
      .set(auth(tenantB.accessToken))
      .send(aircraftPayload)
      .expect(201);
    expect(sameTailOtherTenant.body.data.tailNumber).toBe('N-482AM');
  });

  it('rejects client-supplied tenant identity and malformed aircraft fields', async () => {
    const owner = await register('validation@aeromaint.test', 'Validation MRO');
    await request(app)
      .post('/api/v1/fleet/aircraft')
      .set(auth(owner.accessToken))
      .send({ ...aircraftPayload, organizationId: new mongoose.Types.ObjectId().toString() })
      .expect(400);
    await request(app)
      .post('/api/v1/fleet/aircraft')
      .set(auth(owner.accessToken))
      .send({ ...aircraftPayload, totalAirframeHours: -1 })
      .expect(400);
  });

  it('creates and lists installed components only within the authenticated tenant', async () => {
    const owner = await register('components@aeromaint.test', 'Component MRO');
    const otherTenant = await register('component-other@aeromaint.test', 'Other Component MRO');
    const aircraft = await request(app).post('/api/v1/fleet/aircraft').set(auth(owner.accessToken)).send(aircraftPayload).expect(201);
    const aircraftId = aircraft.body.data.id as string;

    const created = await request(app)
      .post('/api/v1/fleet/aircraft/' + aircraftId + '/components')
      .set(auth(owner.accessToken))
      .send(componentPayload)
      .expect(201);
    expect(created.body.data.status).toBe('installed');
    expect(created.body.data.aircraftId).toBe(aircraftId);

    await request(app)
      .post('/api/v1/fleet/aircraft/' + aircraftId + '/components')
      .set(auth(owner.accessToken))
      .send({ ...componentPayload, serialNumber: 'PUMP-SN-002' })
      .expect(201);

    const componentList = await request(app).get('/api/v1/fleet/components?search=PUMP-900&limit=1').set(auth(owner.accessToken)).expect(200);
    expect(componentList.body.data).toHaveLength(1);
    expect(componentList.body.meta.total).toBe(2);
    expect(componentList.body.meta.pages).toBe(2);

    const otherTenantList = await request(app).get('/api/v1/fleet/components').set(auth(otherTenant.accessToken)).expect(200);
    expect(otherTenantList.body.meta.total).toBe(0);

    await request(app)
      .post('/api/v1/fleet/aircraft/' + aircraftId + '/components')
      .set(auth(owner.accessToken))
      .send(componentPayload)
      .expect(409);
  });

  it('blocks component assignment across organizations and protects aircraft retirement', async () => {
    const ownerA = await register('component-a@aeromaint.test', 'Component Tenant A');
    const ownerB = await register('component-b@aeromaint.test', 'Component Tenant B');
    const aircraftA = await request(app).post('/api/v1/fleet/aircraft').set(auth(ownerA.accessToken)).send(aircraftPayload).expect(201);
    const aircraftB = await request(app).post('/api/v1/fleet/aircraft').set(auth(ownerB.accessToken)).send({ ...aircraftPayload, tailNumber: 'N-990BB', serialNumber: 'AC-SN-990' }).expect(201);
    const component = await request(app)
      .post('/api/v1/fleet/aircraft/' + (aircraftA.body.data.id as string) + '/components')
      .set(auth(ownerA.accessToken))
      .send(componentPayload)
      .expect(201);

    await request(app)
      .patch('/api/v1/fleet/components/' + (component.body.data.id as string))
      .set(auth(ownerB.accessToken))
      .send({ aircraftId: aircraftB.body.data.id })
      .expect(404);

    await request(app).delete('/api/v1/fleet/aircraft/' + (aircraftA.body.data.id as string)).set(auth(ownerA.accessToken)).expect(409);
    await request(app)
      .patch('/api/v1/fleet/aircraft/' + (aircraftA.body.data.id as string))
      .set(auth(ownerA.accessToken))
      .send({ status: 'retired' })
      .expect(409);
    await request(app).delete('/api/v1/fleet/components/' + (component.body.data.id as string)).set(auth(ownerA.accessToken)).expect(200);
    await request(app).delete('/api/v1/fleet/aircraft/' + (aircraftA.body.data.id as string)).set(auth(ownerA.accessToken)).expect(200);
  });

  it('enforces fleet write permission for read-only members', async () => {
    const owner = await register('fleet-admin@aeromaint.test', 'Permission MRO');
    const viewer = await register('fleet-viewer@aeromaint.test', 'Viewer Workspace');
    const membership = await Membership.findOne({ userId: viewer.userId, organizationId: viewer.organizationId });
    if (!membership) throw new Error('Viewer membership fixture was not created.');
    const existingAircraft = await request(app).post('/api/v1/fleet/aircraft').set(auth(owner.accessToken)).send(aircraftPayload).expect(201);
    membership.organizationId = new mongoose.Types.ObjectId(owner.organizationId) as typeof membership.organizationId;
    membership.role = 'viewer';
    await membership.save();
    const viewerToken = await signAccessToken({
      userId: viewer.userId,
      organizationId: owner.organizationId,
      membershipId: String(membership._id),
    });

    await request(app).get('/api/v1/fleet/aircraft').set(auth(viewerToken)).expect(200);
    await request(app).post('/api/v1/fleet/aircraft').set(auth(viewerToken)).send({ ...aircraftPayload, tailNumber: 'N-777VW', serialNumber: 'AC-SN-777' }).expect(403);
    await request(app).get('/api/v1/fleet/aircraft/' + (existingAircraft.body.data.id as string)).set(auth(viewerToken)).expect(200);
  });
});
