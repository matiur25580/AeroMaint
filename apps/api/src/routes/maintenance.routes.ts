import { Router, type Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermission } from '../middleware/authorize.js';
import { Aircraft } from '../models/aircraft.model.js';
import { Component } from '../models/component.model.js';
import { MaintenanceDueItem } from '../models/maintenance-due-item.model.js';
import { MaintenanceProgram } from '../models/maintenance-program.model.js';
import { calculateMaintenanceDue } from '../services/maintenance-planning.service.js';

export const maintenanceRouter = Router();

function escapeRegex(value: string): string {
  const special = new Set(['.', '*', '+', '?', '^', '$', '{', '}', '(', ')', '|', '[', ']', '\\']);
  return [...value].map((character) => (special.has(character) ? `\\${character}` : character)).join('');
}

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'A valid record ID is required.');
const assetTypes = ['aircraft', 'component'] as const;

const programCreateSchema = z.object({
  code: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).default(''),
  revision: z.number().int().min(1).max(9999).default(1),
  status: z.enum(['draft', 'active']).default('draft'),
  assetType: z.enum(assetTypes),
  aircraftTypes: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  componentCategories: z.array(z.string().trim().min(1).max(80)).max(50).default([]),
  intervalDays: z.number().int().min(1).max(36500).nullable().optional(),
  intervalHours: z.number().min(0.1).max(100000).nullable().optional(),
  intervalCycles: z.number().int().min(1).max(10000000).nullable().optional(),
  dueSoonDays: z.number().int().min(0).max(365).default(30),
  dueSoonHours: z.number().min(0).max(10000).default(25),
  dueSoonCycles: z.number().int().min(0).max(100000).default(25),
}).strict().superRefine((value, context) => {
  if (value.intervalDays == null && value.intervalHours == null && value.intervalCycles == null) {
    context.addIssue({ code: 'custom', message: 'At least one maintenance interval is required.' });
  }
  if (value.assetType === 'aircraft' && value.aircraftTypes.length === 0) {
    context.addIssue({ code: 'custom', path: ['aircraftTypes'], message: 'At least one aircraft type is required for an aircraft program.' });
  }
  if (value.assetType === 'component' && value.componentCategories.length === 0) {
    context.addIssue({ code: 'custom', path: ['componentCategories'], message: 'At least one component category is required for a component program.' });
  }
});

const programUpdateSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(2000).optional(),
  revision: z.number().int().min(1).max(9999).optional(),
  status: z.enum(['draft', 'active', 'retired']).optional(),
  aircraftTypes: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  componentCategories: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
  intervalDays: z.number().int().min(1).max(36500).nullable().optional(),
  intervalHours: z.number().min(0.1).max(100000).nullable().optional(),
  intervalCycles: z.number().int().min(1).max(10000000).nullable().optional(),
  dueSoonDays: z.number().int().min(0).max(365).optional(),
  dueSoonHours: z.number().min(0).max(10000).optional(),
  dueSoonCycles: z.number().int().min(0).max(100000).optional(),
}).strict();

const dueItemCreateSchema = z.object({
  assetType: z.enum(assetTypes),
  assetId: objectIdSchema,
  baselineAt: z.coerce.date().optional(),
}).strict();

const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['draft', 'active', 'retired']).optional(),
  assetType: z.enum(assetTypes).optional(),
  search: z.string().trim().max(100).optional(),
});

const dueListSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['scheduled', 'due_soon', 'overdue', 'completed']).optional(),
  assetType: z.enum(assetTypes).optional(),
});

function badRequest(response: Response, message: string, details?: unknown) {
  response.status(400).json({ error: { code: 'VALIDATION_ERROR', message, ...(details ? { details } : {}) } });
}

function duplicateConflict(response: Response, message: string) {
  response.status(409).json({ error: { code: 'DUPLICATE_RECORD', message } });
}

maintenanceRouter.use(authenticate);

maintenanceRouter.get('/programs', requirePermission('maintenance:read'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsed = listSchema.safeParse(request.query);
  if (!parsed.success) return badRequest(response, 'Invalid maintenance program query.', parsed.error.flatten().fieldErrors);
  const { page, limit, status, assetType, search } = parsed.data;
  const filter: Record<string, unknown> = { organizationId: auth.organizationId };
  if (status) filter.status = status;
  if (assetType) filter.assetType = assetType;
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');

    filter.$or = [{ code: regex }, { name: regex }, { description: regex }];
  }
  const [items, total] = await Promise.all([
    MaintenanceProgram.find(filter).sort({ updatedAt: -1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    MaintenanceProgram.countDocuments(filter),
  ]);
  response.status(200).json({ data: items.map((item) => ({ ...item, id: String(item._id), organizationId: undefined })), meta: { page, limit, total, pages: Math.ceil(total / limit) } });
});

maintenanceRouter.post('/programs', requirePermission('maintenance:planning:manage'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsed = programCreateSchema.safeParse(request.body);
  if (!parsed.success) return badRequest(response, 'Invalid maintenance program.', parsed.error.flatten().fieldErrors);
  try {
    const program = await MaintenanceProgram.create({ ...parsed.data, organizationId: auth.organizationId });
    response.status(201).json({ data: { ...program.toObject(), id: String(program._id), organizationId: undefined } });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 11000) return duplicateConflict(response, 'A maintenance program with this code already exists in your organization.');
    throw error;
  }
});

maintenanceRouter.get('/programs/:programId', requirePermission('maintenance:read'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsedId = objectIdSchema.safeParse(request.params.programId);
  if (!parsedId.success) return badRequest(response, 'Invalid maintenance program ID.');
  const program = await MaintenanceProgram.findOne({ _id: parsedId.data, organizationId: auth.organizationId }).lean();
  if (!program) return response.status(404).json({ error: { code: 'MAINTENANCE_PROGRAM_NOT_FOUND', message: 'Maintenance program not found.' } });
  response.status(200).json({ data: { ...program, id: String(program._id), organizationId: undefined } });
});

maintenanceRouter.patch('/programs/:programId', requirePermission('maintenance:planning:manage'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsedId = objectIdSchema.safeParse(request.params.programId);
  const parsed = programUpdateSchema.safeParse(request.body);
  if (!parsedId.success || !parsed.success || Object.keys(parsed.data ?? {}).length === 0) return badRequest(response, 'A valid program ID and at least one valid field are required.', parsed.success ? undefined : parsed.error.flatten().fieldErrors);
  const current = await MaintenanceProgram.findOne({ _id: parsedId.data, organizationId: auth.organizationId });
  if (!current) return response.status(404).json({ error: { code: 'MAINTENANCE_PROGRAM_NOT_FOUND', message: 'Maintenance program not found.' } });
  Object.assign(current, parsed.data);
  if (current.intervalDays == null && current.intervalHours == null && current.intervalCycles == null) return badRequest(response, 'At least one maintenance interval must remain configured.');
  if (current.assetType === 'aircraft' && current.aircraftTypes.length === 0) return badRequest(response, 'At least one aircraft type is required.');
  if (current.assetType === 'component' && current.componentCategories.length === 0) return badRequest(response, 'At least one component category is required.');
  await current.save();
  response.status(200).json({ data: { ...current.toObject(), id: String(current._id), organizationId: undefined } });
});

maintenanceRouter.post('/programs/:programId/due-items', requirePermission('maintenance:planning:manage'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsedId = objectIdSchema.safeParse(request.params.programId);
  const parsed = dueItemCreateSchema.safeParse(request.body);
  if (!parsedId.success || !parsed.success) return badRequest(response, 'Invalid maintenance program or due-item input.', parsed.success ? undefined : parsed.error.flatten().fieldErrors);
  const program = await MaintenanceProgram.findOne({ _id: parsedId.data, organizationId: auth.organizationId, status: 'active' }).lean();
  if (!program) return response.status(404).json({ error: { code: 'MAINTENANCE_PROGRAM_NOT_FOUND', message: 'An active maintenance program in this organization is required.' } });
  if (program.assetType !== parsed.data.assetType) return badRequest(response, 'The asset type does not match this maintenance program.');
  const asset = parsed.data.assetType === 'aircraft'
    ? await Aircraft.findOne({ _id: parsed.data.assetId, organizationId: auth.organizationId, status: { $ne: 'retired' } }).lean()
    : await Component.findOne({ _id: parsed.data.assetId, organizationId: auth.organizationId, status: { $ne: 'retired' } }).lean();
  if (!asset) return response.status(404).json({ error: { code: 'MAINTENANCE_ASSET_NOT_FOUND', message: 'The asset was not found in this organization.' } });
  if (parsed.data.assetType === 'aircraft') {
    const aircraft = asset as NonNullable<typeof asset> & { aircraftType: string; totalAirframeHours: number; totalCycles: number };
    if (program.aircraftTypes.length > 0 && !program.aircraftTypes.includes(aircraft.aircraftType)) return badRequest(response, 'This aircraft is not applicable to the selected maintenance program.');
  } else {
    const component = asset as NonNullable<typeof asset> & { category: string; timeSinceNewHours: number; cyclesSinceNew: number };
    if (program.componentCategories.length > 0 && !program.componentCategories.includes(component.category)) return badRequest(response, 'This component is not applicable to the selected maintenance program.');
  }
  const currentHours = parsed.data.assetType === 'aircraft'
    ? (asset as { totalAirframeHours: number }).totalAirframeHours
    : (asset as { timeSinceNewHours: number }).timeSinceNewHours;
  const currentCycles = parsed.data.assetType === 'aircraft'
    ? (asset as { totalCycles: number }).totalCycles
    : (asset as { cyclesSinceNew: number }).cyclesSinceNew;
  // Usage baselines are server-derived from the tenant-scoped asset record; clients cannot backdate counters.
  const baselineHours = currentHours ?? null;
  const baselineCycles = currentCycles ?? null;
  if (program.intervalHours !== null && baselineHours === null) return badRequest(response, 'A baseline hour value is required for an hour-based interval.');
  if (program.intervalCycles !== null && baselineCycles === null) return badRequest(response, 'A baseline cycle value is required for a cycle-based interval.');
  const baselineAt = parsed.data.baselineAt ?? new Date();
  const calculated = calculateMaintenanceDue({
    program,
    baselineAt,
    baselineHours,
    baselineCycles,
    currentHours,
    currentCycles,
    sourceUpdatedAt: asset.updatedAt ?? null,
  });
  try {
    const item = await MaintenanceDueItem.create({
      organizationId: auth.organizationId,
      programId: program._id,
      assetType: parsed.data.assetType,
      assetId: new mongoose.Types.ObjectId(parsed.data.assetId),
      baselineAt,
      baselineHours,
      baselineCycles,
      dueAt: calculated.dueAt,
      dueHours: calculated.dueHours,
      dueCycles: calculated.dueCycles,
      status: calculated.status,
      calculationSnapshot: calculated.calculationSnapshot,
    });
    response.status(201).json({ data: { ...item.toObject(), id: String(item._id), organizationId: undefined } });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 11000) return duplicateConflict(response, 'A due item already exists for this program and asset.');
    throw error;
  }
});

maintenanceRouter.get('/due-items', requirePermission('maintenance:read'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsed = dueListSchema.safeParse(request.query);
  if (!parsed.success) return badRequest(response, 'Invalid due-item query.', parsed.error.flatten().fieldErrors);
  const { page, limit, status, assetType } = parsed.data;
  const filter: Record<string, unknown> = { organizationId: auth.organizationId };
  if (assetType) filter.assetType = assetType;

  // Status is calculated against current asset counters, so apply it before pagination.
  const candidates = await MaintenanceDueItem.find(filter).sort({ dueAt: 1, _id: 1 }).lean();
  const hydrated = await Promise.all(candidates.map(async (item) => {
    const program = await MaintenanceProgram.findOne({ _id: item.programId, organizationId: auth.organizationId }).lean();
    if (!program || item.status === 'completed') return { ...item, id: String(item._id), organizationId: undefined };
    const asset = item.assetType === 'aircraft'
      ? await Aircraft.findOne({ _id: item.assetId, organizationId: auth.organizationId }).lean()
      : await Component.findOne({ _id: item.assetId, organizationId: auth.organizationId }).lean();
    if (!asset) return { ...item, id: String(item._id), organizationId: undefined };
    const currentHours = item.assetType === 'aircraft'
      ? (asset as { totalAirframeHours: number }).totalAirframeHours
      : (asset as { timeSinceNewHours: number }).timeSinceNewHours;
    const currentCycles = item.assetType === 'aircraft'
      ? (asset as { totalCycles: number }).totalCycles
      : (asset as { cyclesSinceNew: number }).cyclesSinceNew;
    const calculated = calculateMaintenanceDue({
      program,
      baselineAt: item.baselineAt,
      baselineHours: item.baselineHours ?? null,
      baselineCycles: item.baselineCycles ?? null,
      currentHours,
      currentCycles,
      sourceUpdatedAt: asset.updatedAt ?? null,
    });
    return {
      ...item,
      id: String(item._id),
      organizationId: undefined,
      status: calculated.status,
      dueAt: calculated.dueAt,
      dueHours: calculated.dueHours,
      dueCycles: calculated.dueCycles,
      calculationSnapshot: calculated.calculationSnapshot,
    };
  }));
  const filtered = status ? hydrated.filter((item) => item.status === status) : hydrated;
  const total = filtered.length;
  const items = filtered.slice((page - 1) * limit, page * limit);
  response.status(200).json({ data: items, meta: { page, limit, total, pages: Math.ceil(total / limit) } });
});
