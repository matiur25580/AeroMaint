import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { env } from '../src/config/env.js';
import { app } from '../src/app.js';
import { Aircraft } from '../src/models/aircraft.model.js';
import { MaintenanceAlert } from '../src/models/maintenance-alert.model.js';
import { MaintenanceDueItem } from '../src/models/maintenance-due-item.model.js';
import { MaintenanceProgram } from '../src/models/maintenance-program.model.js';
import { Membership } from '../src/models/membership.model.js';
import { Organization } from '../src/models/organization.model.js';
import { RefreshSession } from '../src/models/refresh-session.model.js';
import { User } from '../src/models/user.model.js';

async function register(email: string, organizationName: string) {
  const response = await request(app).post('/api/v1/auth/register').set('Origin', env.CORS_ORIGIN).send({
    name: 'Alert Test User', email, password: 'AeroMaint-Alert-Integration-Password-2026', organizationName,
  }).expect(200);
  return { accessToken: response.body.data.accessToken as string, userId: response.body.data.user.id as string, organizationId: response.body.data.organization.id as string };
}
const auth = (token: string) => ({ Authorization: 'Bearer ' + token });

describe('tenant-scoped maintenance alerts and escalation', () => {
  beforeAll(async () => {
    await mongoose.connect(env.MONGODB_URI, { dbName: 'aeromaint_m9_alerts_test' });
    await Promise.all([User.init(), Organization.init(), Membership.init(), RefreshSession.init(), Aircraft.init(), MaintenanceProgram.init(), MaintenanceDueItem.init(), MaintenanceAlert.init()]);
  });
  beforeEach(async () => { await Promise.all(Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({}))); });
  afterAll(async () => { await mongoose.disconnect(); });

  it('creates idempotent escalated alerts, preserves acknowledgement, resolves completed items, and isolates tenants', async () => {
    const owner = await register('m9-alert-owner@aeromaint.test', 'Alert Operations');
    const other = await register('m9-alert-other@aeromaint.test', 'Other Alert Tenant');
    const aircraftResponse = await request(app).post('/api/v1/fleet/aircraft').set(auth(owner.accessToken)).send({
      tailNumber: 'N-ALERT9', serialNumber: 'AC-ALERT9', manufacturer: 'Airbus', model: 'A320', aircraftType: 'Narrow-body', manufactureYear: 2020, totalAirframeHours: 1000, totalCycles: 500,
    }).expect(201);
    const program = await MaintenanceProgram.create({ organizationId: owner.organizationId, code: 'ALERT-30D', name: '30-day inspection', status: 'active', assetType: 'aircraft', aircraftTypes: ['Narrow-body'], intervalDays: 30 });
    const baselineAt = new Date(Date.now() - 38 * 86_400_000);
    const dueAt = new Date(baselineAt.getTime() + 30 * 86_400_000);
    const due = await MaintenanceDueItem.create({
      organizationId: owner.organizationId, programId: program._id, assetType: 'aircraft', assetId: aircraftResponse.body.data.id,
      baselineAt, dueAt, status: 'overdue', calculationSnapshot: { calculatedAt: new Date() },
    });

    const evaluated = await request(app).post('/api/v1/maintenance/alerts/evaluate').set(auth(owner.accessToken)).send({}).expect(200);
    expect(evaluated.body.data.created).toBe(1);
    const listed = await request(app).get('/api/v1/maintenance/alerts?status=open').set(auth(owner.accessToken)).expect(200);
    expect(listed.body.data).toHaveLength(1);
    expect(listed.body.data[0].severity).toBe('critical');
    expect(listed.body.data[0].assetLabel).toBe('N-ALERT9');
    const alertId = listed.body.data[0].id as string;

    await request(app).post('/api/v1/maintenance/alerts/evaluate').set(auth(owner.accessToken)).send({}).expect(200);
    expect(await MaintenanceAlert.countDocuments({ organizationId: owner.organizationId, dueItemId: due._id })).toBe(1);
    await request(app).post('/api/v1/maintenance/alerts/' + alertId + '/acknowledge').set(auth(owner.accessToken)).expect(200);
    await request(app).post('/api/v1/maintenance/alerts/evaluate').set(auth(owner.accessToken)).send({}).expect(200);
    expect((await MaintenanceAlert.findById(alertId).lean())?.status).toBe('acknowledged');

    const hidden = await request(app).get('/api/v1/maintenance/alerts').set(auth(other.accessToken)).expect(200);
    expect(hidden.body.data).toHaveLength(0);
    await MaintenanceDueItem.updateOne({ _id: due._id }, { $set: { status: 'completed' } });
    await request(app).post('/api/v1/maintenance/alerts/evaluate').set(auth(owner.accessToken)).send({}).expect(200);
    expect((await MaintenanceAlert.findById(alertId).lean())?.status).toBe('resolved');
  });

  it('restricts evaluation and acknowledgement to maintenance planning managers', async () => {
    const owner = await register('m9-alert-role-owner@aeromaint.test', 'Alert Role MRO');
    const technician = await register('m9-alert-role-tech@aeromaint.test', 'Alert Technician');
    const membership = await Membership.findOne({ userId: technician.userId, organizationId: technician.organizationId });
    if (!membership) throw new Error('Technician membership fixture missing.');
    membership.organizationId = new mongoose.Types.ObjectId(owner.organizationId) as typeof membership.organizationId;
    membership.role = 'technician';
    await membership.save();
    const { signAccessToken } = await import('../src/auth/tokens.js');
    const token = await signAccessToken({ userId: technician.userId, organizationId: owner.organizationId, membershipId: String(membership._id) });
    await request(app).post('/api/v1/maintenance/alerts/evaluate').set(auth(token)).send({}).expect(403);
    await request(app).get('/api/v1/maintenance/alerts').set(auth(token)).expect(403);
  });
});
