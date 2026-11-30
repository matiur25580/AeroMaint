import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { env } from '../src/config/env.js';
import { app } from '../src/app.js';
import { Aircraft } from '../src/models/aircraft.model.js';
import { MaintenanceDueItem } from '../src/models/maintenance-due-item.model.js';
import { MaintenanceProgram } from '../src/models/maintenance-program.model.js';
import { InspectionTemplate } from '../src/models/inspection-template.model.js';
import { Inspection } from '../src/models/inspection.model.js';
import { Finding } from '../src/models/finding.model.js';
import { Membership } from '../src/models/membership.model.js';
import { Organization } from '../src/models/organization.model.js';
import { RefreshSession } from '../src/models/refresh-session.model.js';
import { User } from '../src/models/user.model.js';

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
      name: 'Maintenance Test User',
      email,
      password: 'AeroMaint-Maintenance-Integration-Password-2026',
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
  tailNumber: 'N-204AM',
  serialNumber: 'AC-MAINT-204',
  manufacturer: 'Airbus',
  model: 'A320-200',
  aircraftType: 'Narrow-body',
  manufactureYear: 2020,
  totalAirframeHours: 1500,
  totalCycles: 800,
};

describe('tenant-scoped maintenance planning', () => {
  beforeAll(async () => {
    await mongoose.connect(env.MONGODB_URI, { dbName: 'aeromaint_maintenance_test' });
    await Promise.all([
      User.init(), Organization.init(), Membership.init(), RefreshSession.init(),
      Aircraft.init(), MaintenanceProgram.init(), MaintenanceDueItem.init(),
      InspectionTemplate.init(), Inspection.init(), Finding.init(),
    ]);
  });

  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({})));
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  it('creates a maintenance program and calculates a due item from a usage snapshot', async () => {
    const owner = await register('maintenance-owner@aeromaint.test', 'Maintenance Operations');
    const aircraft = await request(app).post('/api/v1/fleet/aircraft').set(auth(owner.accessToken)).send(aircraftPayload).expect(201);
    const program = await request(app)
      .post('/api/v1/maintenance/programs')
      .set(auth(owner.accessToken))
      .send({
        code: 'A320-600FH',
        name: '600 flight-hour inspection',
        description: 'Scheduled inspection interval for narrow-body aircraft.',
        status: 'active',
        assetType: 'aircraft',
        aircraftTypes: ['Narrow-body'],
        intervalHours: 600,
        dueSoonHours: 50,
      })
      .expect(201);
    expect(program.body.data.organizationId).toBeUndefined();

    const due = await request(app)
      .post('/api/v1/maintenance/programs/' + program.body.data.id + '/due-items')
      .set(auth(owner.accessToken))
      .send({ assetType: 'aircraft', assetId: aircraft.body.data.id })
      .expect(201);
    expect(due.body.data.baselineHours).toBe(1500);
    expect(due.body.data.dueHours).toBe(2100);
    expect(due.body.data.status).toBe('scheduled');

    await Aircraft.updateOne({ _id: aircraft.body.data.id }, { $set: { totalAirframeHours: 2060 } });
    const dueList = await request(app).get('/api/v1/maintenance/due-items').set(auth(owner.accessToken)).expect(200);
    expect(dueList.body.data[0].status).toBe('due_soon');
    expect(dueList.body.data[0].calculationSnapshot.currentHours).toBe(2060);
  });

  it('rejects client tenant identifiers and non-applicable assets', async () => {
    const owner = await register('maintenance-validation@aeromaint.test', 'Maintenance Validation');
    const aircraft = await request(app).post('/api/v1/fleet/aircraft').set(auth(owner.accessToken)).send(aircraftPayload).expect(201);
    await request(app)
      .post('/api/v1/maintenance/programs')
      .set(auth(owner.accessToken))
      .send({
        code: 'INVALID-PROGRAM',
        name: 'Invalid program',
        assetType: 'aircraft',
        aircraftTypes: ['Narrow-body'],
        intervalDays: 90,
        organizationId: owner.organizationId,
      })
      .expect(400);

    const program = await request(app)
      .post('/api/v1/maintenance/programs')
      .set(auth(owner.accessToken))
      .send({ code: 'WIDE-BODY-CHK', name: 'Wide body check', status: 'active', assetType: 'aircraft', aircraftTypes: ['Wide-body'], intervalDays: 90 })
      .expect(201);
    await request(app)
      .post('/api/v1/maintenance/programs/' + program.body.data.id + '/due-items')
      .set(auth(owner.accessToken))
      .send({ assetType: 'aircraft', assetId: aircraft.body.data.id })
      .expect(400);
  });

  it('does not expose another tenant programs or due items', async () => {
    const tenantA = await register('maintenance-tenant-a@aeromaint.test', 'Maintenance Tenant A');
    const tenantB = await register('maintenance-tenant-b@aeromaint.test', 'Maintenance Tenant B');
    const program = await request(app)
      .post('/api/v1/maintenance/programs')
      .set(auth(tenantA.accessToken))
      .send({ code: 'TENANT-A-90D', name: 'Tenant A 90 day check', status: 'active', assetType: 'aircraft', aircraftTypes: ['Narrow-body'], intervalDays: 90 })
      .expect(201);
    await request(app).get('/api/v1/maintenance/programs/' + program.body.data.id).set(auth(tenantB.accessToken)).expect(404);
    const list = await request(app).get('/api/v1/maintenance/programs').set(auth(tenantB.accessToken)).expect(200);
    expect(list.body.meta.total).toBe(0);
    const dueItems = await request(app).get('/api/v1/maintenance/due-items').set(auth(tenantB.accessToken)).expect(200);
    expect(dueItems.body.meta.total).toBe(0);
  });

  it('limits maintenance program administration to management roles', async () => {
    const owner = await register('maintenance-role-owner@aeromaint.test', 'Maintenance Role MRO');
    const technician = await register('maintenance-technician@aeromaint.test', 'Technician Workspace');
    const membership = await Membership.findOne({ userId: technician.userId, organizationId: technician.organizationId });
    if (!membership) throw new Error('Technician membership fixture was not created.');
    membership.organizationId = new mongoose.Types.ObjectId(owner.organizationId) as typeof membership.organizationId;
    membership.role = 'technician';
    await membership.save();
    const { signAccessToken } = await import('../src/auth/tokens.js');
    const technicianToken = await signAccessToken({
      userId: technician.userId,
      organizationId: owner.organizationId,
      membershipId: String(membership._id),
    });
    await request(app)
      .post('/api/v1/maintenance/programs')
      .set(auth(technicianToken))
      .send({ code: 'TECH-CHECK', name: 'Technician check', status: 'active', assetType: 'aircraft', aircraftTypes: ['Narrow-body'], intervalDays: 30 })
      .expect(403);
    await request(app).get('/api/v1/maintenance/programs').set(auth(technicianToken)).expect(200);
  });
});
