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
import { WorkOrder } from '../src/models/work-order.model.js';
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
      InspectionTemplate.init(), Inspection.init(), Finding.init(), WorkOrder.init(),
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

  it('runs a versioned inspection and records findings against the inspected asset', async () => {
    const owner = await register('inspection-owner@aeromaint.test', 'Inspection Operations');
    const aircraft = await request(app).post('/api/v1/fleet/aircraft').set(auth(owner.accessToken)).send(aircraftPayload).expect(201);
    const template = await request(app).post('/api/v1/inspections/templates').set(auth(owner.accessToken)).send({
      code: 'A320-WALKAROUND', name: 'A320 walkaround inspection', assetType: 'aircraft', status: 'active',
      questions: [
        { key: 'lights', label: 'Are exterior lights serviceable?', responseType: 'pass_fail', required: true },
        { key: 'tire_pressure', label: 'Record tire pressure', responseType: 'number', required: true, minValue: 10, maxValue: 300 },
      ],
    }).expect(201);
    const inspection = await request(app).post('/api/v1/inspections').set(auth(owner.accessToken))
      .send({ templateId: template.body.data.id, assetType: 'aircraft', assetId: aircraft.body.data.id }).expect(201);
    expect(inspection.body.data.templateRevision).toBe(1);
    await request(app).post('/api/v1/inspections/' + inspection.body.data.id + '/submit').set(auth(owner.accessToken)).expect(400);
    await request(app).patch('/api/v1/inspections/' + inspection.body.data.id + '/responses').set(auth(owner.accessToken)).send({
      responses: [
        { questionKey: 'lights', value: false, comment: 'Left wing light not operating' },
        { questionKey: 'tire_pressure', value: 185 },
      ],
    }).expect(200);
    const submitted = await request(app).post('/api/v1/inspections/' + inspection.body.data.id + '/submit').set(auth(owner.accessToken)).expect(200);
    expect(submitted.body.data.status).toBe('submitted');
    const finding = await request(app).post('/api/v1/inspections/' + inspection.body.data.id + '/findings').set(auth(owner.accessToken))
      .send({ title: 'Left wing light inoperative', description: 'Exterior navigation light did not illuminate during inspection.', severity: 'medium' }).expect(201);
    expect(finding.body.data.assetId).toBe(aircraft.body.data.id);
    const resolved = await request(app).patch('/api/v1/inspections/findings/' + finding.body.data.id).set(auth(owner.accessToken))
      .send({ status: 'resolved', correctiveAction: 'Replaced lamp and completed operational check.' }).expect(200);
    expect(resolved.body.data.status).toBe('resolved');
    expect(resolved.body.data.resolvedAt).toBeTruthy();
  });

  it('enforces tenant boundaries for inspection templates and inspections', async () => {
    const tenantA = await register('inspection-tenant-a@aeromaint.test', 'Inspection Tenant A');
    const tenantB = await register('inspection-tenant-b@aeromaint.test', 'Inspection Tenant B');
    const aircraft = await request(app).post('/api/v1/fleet/aircraft').set(auth(tenantA.accessToken)).send(aircraftPayload).expect(201);
    const template = await request(app).post('/api/v1/inspections/templates').set(auth(tenantA.accessToken)).send({
      code: 'TENANT-A-INSPECT', name: 'Tenant A inspection', assetType: 'aircraft', status: 'active',
      questions: [{ key: 'check', label: 'Perform check', responseType: 'pass_fail' }],
    }).expect(201);
    const inspection = await request(app).post('/api/v1/inspections').set(auth(tenantA.accessToken))
      .send({ templateId: template.body.data.id, assetType: 'aircraft', assetId: aircraft.body.data.id }).expect(201);
    await request(app).patch('/api/v1/inspections/' + inspection.body.data.id + '/responses').set(auth(tenantB.accessToken))
      .send({ responses: [] }).expect(404);
    const templates = await request(app).get('/api/v1/inspections/templates').set(auth(tenantB.accessToken)).expect(200);
    expect(templates.body.meta.total).toBe(0);
    const inspections = await request(app).get('/api/v1/inspections').set(auth(tenantB.accessToken)).expect(200);
    expect(inspections.body.meta.total).toBe(0);
  });

  it('rejects invalid inspection answer types and duplicate question keys', async () => {
    const owner = await register('inspection-validation@aeromaint.test', 'Inspection Validation');
    const aircraft = await request(app).post('/api/v1/fleet/aircraft').set(auth(owner.accessToken)).send(aircraftPayload).expect(201);
    const template = await request(app).post('/api/v1/inspections/templates').set(auth(owner.accessToken)).send({
      code: 'VALIDATION-TEMPLATE', name: 'Validation template', assetType: 'aircraft', status: 'active',
      questions: [{ key: 'boolean', label: 'Boolean question', responseType: 'pass_fail' }],
    }).expect(201);
    const inspection = await request(app).post('/api/v1/inspections').set(auth(owner.accessToken))
      .send({ templateId: template.body.data.id, assetType: 'aircraft', assetId: aircraft.body.data.id }).expect(201);
    await request(app).patch('/api/v1/inspections/' + inspection.body.data.id + '/responses').set(auth(owner.accessToken))
      .send({ responses: [{ questionKey: 'boolean', value: 'yes' }] }).expect(400);
    await request(app).patch('/api/v1/inspections/' + inspection.body.data.id + '/responses').set(auth(owner.accessToken))
      .send({ responses: [{ questionKey: 'boolean', value: true }, { questionKey: 'boolean', value: false }] }).expect(400);
  });


  it('executes a work order through technician rework, independent approval, and close-out', async () => {
    const owner = await register('work-order-owner@aeromaint.test', 'Work Order Operations');
    const technician = await register('work-order-tech@aeromaint.test', 'Technician Account');
    const reviewer = await register('work-order-reviewer@aeromaint.test', 'Reviewer Account');
    const techMembership = await Membership.findOne({ userId: technician.userId, organizationId: technician.organizationId });
    const reviewerMembership = await Membership.findOne({ userId: reviewer.userId, organizationId: reviewer.organizationId });
    if (!techMembership || !reviewerMembership) throw new Error('Work order membership fixtures were not created.');
    techMembership.organizationId = new mongoose.Types.ObjectId(owner.organizationId) as typeof techMembership.organizationId;
    techMembership.role = 'technician';
    reviewerMembership.organizationId = new mongoose.Types.ObjectId(owner.organizationId) as typeof reviewerMembership.organizationId;
    reviewerMembership.role = 'maintenance_manager';
    await Promise.all([techMembership.save(), reviewerMembership.save()]);
    const { signAccessToken } = await import('../src/auth/tokens.js');
    const techToken = await signAccessToken({ userId: technician.userId, organizationId: owner.organizationId, membershipId: String(techMembership._id) });
    const reviewerToken = await signAccessToken({ userId: reviewer.userId, organizationId: owner.organizationId, membershipId: String(reviewerMembership._id) });

    const aircraft = await request(app).post('/api/v1/fleet/aircraft').set(auth(owner.accessToken)).send(aircraftPayload).expect(201);
    const created = await request(app).post('/api/v1/work-orders').set(auth(owner.accessToken)).send({
      title: 'Replace and inspect exterior navigation light',
      description: 'Correct the inspection finding and record the operational check.',
      priority: 'high',
      assetType: 'aircraft',
      assetId: aircraft.body.data.id,
      tasks: [{ title: 'Replace failed lamp', estimatedHours: 1.5 }, { title: 'Perform operational test', estimatedHours: 0.5 }],
    }).expect(201);
    expect(created.body.data.status).toBe('draft');
    expect(created.body.data.number).toMatch(/^WO-\\d{4}-[A-F0-9]{24}$/);
    const id = created.body.data.id as string;

    await request(app).post('/api/v1/work-orders/' + id + '/open').set(auth(owner.accessToken)).expect(200);
    await request(app).post('/api/v1/work-orders/' + id + '/assign').set(auth(owner.accessToken)).send({ userId: technician.userId }).expect(200);
    const assignedList = await request(app).get('/api/v1/work-orders').set(auth(techToken)).query({ assignedTo: reviewer.userId }).expect(200);
    expect(assignedList.body.meta.total).toBe(1);
    await request(app).post('/api/v1/work-orders/' + id + '/start').set(auth(techToken)).expect(200);
    const started = await request(app).get('/api/v1/work-orders/' + id).set(auth(techToken)).expect(200);
    for (const task of started.body.data.tasks) {
      await request(app).patch('/api/v1/work-orders/' + id + '/tasks/' + task._id).set(auth(techToken)).send({ status: 'completed', actualHours: 1 }).expect(200);
    }
    await request(app).post('/api/v1/work-orders/' + id + '/submit-review').set(auth(techToken)).expect(200);
    await request(app).post('/api/v1/work-orders/' + id + '/review').set(auth(techToken)).send({ decision: 'approved', notes: 'This must be independently reviewed.' }).expect(403);
    const rejected = await request(app).post('/api/v1/work-orders/' + id + '/review').set(auth(reviewerToken))
      .send({ decision: 'rejected', notes: 'Repeat the operational test and record the result.' }).expect(200);
    expect(rejected.body.data.status).toBe('in_progress');
    const taskId = rejected.body.data.tasks[0]._id as string;
    await request(app).patch('/api/v1/work-orders/' + id + '/tasks/' + taskId).set(auth(techToken)).send({ status: 'pending' }).expect(200);
    await request(app).patch('/api/v1/work-orders/' + id + '/tasks/' + taskId).set(auth(techToken)).send({ status: 'completed', actualHours: 0.75 }).expect(200);
    await request(app).post('/api/v1/work-orders/' + id + '/submit-review').set(auth(techToken)).expect(200);
    await request(app).post('/api/v1/work-orders/' + id + '/review').set(auth(reviewerToken))
      .send({ decision: 'approved', notes: 'Rework verified; operational result accepted.' }).expect(200);
    const closed = await request(app).post('/api/v1/work-orders/' + id + '/close').set(auth(reviewerToken)).expect(200);
    expect(closed.body.data.status).toBe('closed');
    expect(closed.body.data.events.length).toBeGreaterThanOrEqual(9);
  });

  it('enforces tenant boundaries for work-order assets and lists', async () => {
    const tenantA = await register('work-order-tenant-a@aeromaint.test', 'Work Order Tenant A');
    const tenantB = await register('work-order-tenant-b@aeromaint.test', 'Work Order Tenant B');
    const aircraft = await request(app).post('/api/v1/fleet/aircraft').set(auth(tenantA.accessToken)).send(aircraftPayload).expect(201);
    await request(app).post('/api/v1/work-orders').set(auth(tenantB.accessToken)).send({
      title: 'Cross tenant maintenance', assetType: 'aircraft', assetId: aircraft.body.data.id,
      tasks: [{ title: 'Inspect aircraft' }],
    }).expect(404);
    const list = await request(app).get('/api/v1/work-orders').set(auth(tenantB.accessToken)).expect(200);
    expect(list.body.meta.total).toBe(0);
  });

});
