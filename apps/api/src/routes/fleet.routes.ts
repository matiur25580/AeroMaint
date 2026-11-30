import { Router, type Response } from 'express';
import { z } from 'zod';
import { requirePermission } from '../middleware/authorize.js';
import { Aircraft } from '../models/aircraft.model.js';
import { Component } from '../models/component.model.js';

export const fleetRouter = Router();

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'A valid record ID is required.');
const aircraftStatuses = ['active', 'maintenance', 'grounded', 'retired'] as const;
const componentStatuses = ['serviceable', 'installed', 'unserviceable', 'repair', 'retired'] as const;

const aircraftCreateSchema = z.object({
  tailNumber: z.string().trim().min(2).max(20),
  serialNumber: z.string().trim().min(1).max(80),
  manufacturer: z.string().trim().min(1).max(100),
  model: z.string().trim().min(1).max(100),
  aircraftType: z.string().trim().min(1).max(80),
  manufactureYear: z.number().int().min(1900).max(2100).optional(),
  status: z.enum(aircraftStatuses).default('active'),
  totalAirframeHours: z.number().min(0).max(1_000_000).default(0),
  totalCycles: z.number().int().min(0).max(10_000_000).default(0),
  baseLocation: z.string().trim().max(160).default(''),
  notes: z.string().trim().max(2000).default(''),
}).strict();

const aircraftUpdateSchema = aircraftCreateSchema.partial().strict();

const componentCreateSchema = z.object({
  partNumber: z.string().trim().min(1).max(80),
  serialNumber: z.string().trim().min(1).max(80),
  manufacturer: z.string().trim().min(1).max(100),
  description: z.string().trim().min(1).max(240),
  category: z.string().trim().min(1).max(80),
  status: z.enum(componentStatuses).default('installed'),
  position: z.string().trim().max(100).default(''),
  timeSinceNewHours: z.number().min(0).max(1_000_000).default(0),
  cyclesSinceNew: z.number().int().min(0).max(10_000_000).default(0),
}).strict();

const componentUpdateSchema = z.object({
  aircraftId: objectIdSchema.nullable().optional(),
  partNumber: z.string().trim().min(1).max(80).optional(),
  serialNumber: z.string().trim().min(1).max(80).optional(),
  manufacturer: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().min(1).max(240).optional(),
  category: z.string().trim().min(1).max(80).optional(),
  status: z.enum(componentStatuses).optional(),
  position: z.string().trim().max(100).optional(),
  timeSinceNewHours: z.number().min(0).max(1_000_000).optional(),
  cyclesSinceNew: z.number().int().min(0).max(10_000_000).optional(),
}).strict();

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  status: z.enum(aircraftStatuses).optional(),
  sortBy: z.enum(['tailNumber', 'manufacturer', 'model', 'status', 'createdAt', 'updatedAt']).default('updatedAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
});

const componentListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  status: z.enum(componentStatuses).optional(),
  category: z.string().trim().max(80).optional(),
  sortBy: z.enum(['partNumber', 'serialNumber', 'manufacturer', 'status', 'createdAt', 'updatedAt']).default('updatedAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
});

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function badRequest(response: Response, message: string, details?: unknown) {
  response.status(400).json({ error: { code: 'VALIDATION_ERROR', message, ...(details ? { details } : {}) } });
}

function duplicateConflict(response: Response, message: string) {
  response.status(409).json({ error: { code: 'DUPLICATE_RECORD', message } });
}

fleetRouter.use((request, response, next) => {
  if (!request.auth) {
    response.status(401).json({ error: { code: 'AUTHENTICATION_REQUIRED', message: 'Sign in is required.' } });
    return;
  }
  next();
});

fleetRouter.get('/aircraft', requirePermission('fleet:read'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsed = listQuerySchema.safeParse(request.query);
  if (!parsed.success) return badRequest(response, 'Invalid aircraft query parameters.', parsed.error.flatten().fieldErrors);
  const { page, limit, search, status, sortBy, order } = parsed.data;
  const filter: Record<string, unknown> = { organizationId: auth.organizationId };
  if (status) filter.status = status;
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ tailNumber: regex }, { serialNumber: regex }, { manufacturer: regex }, { model: regex }, { aircraftType: regex }];
  }
  const [items, total] = await Promise.all([
    Aircraft.find(filter).sort({ [sortBy]: order === 'asc' ? 1 : -1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Aircraft.countDocuments(filter),
  ]);
  response.status(200).json({ data: items.map((item) => ({ ...item, id: String(item._id), organizationId: undefined })), meta: { page, limit, total, pages: Math.ceil(total / limit) } });
});

fleetRouter.post('/aircraft', requirePermission('fleet:write'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsed = aircraftCreateSchema.safeParse(request.body);
  if (!parsed.success) return badRequest(response, 'Invalid aircraft record.', parsed.error.flatten().fieldErrors);
  try {
    const aircraft = await Aircraft.create({ ...parsed.data, organizationId: auth.organizationId });
    response.status(201).json({ data: { ...aircraft.toObject(), id: String(aircraft._id), organizationId: undefined } });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 11000) return duplicateConflict(response, 'An aircraft with this tail number or serial number already exists in your organization.');
    throw error;
  }
});

fleetRouter.get('/aircraft/:aircraftId', requirePermission('fleet:read'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsedId = objectIdSchema.safeParse(request.params.aircraftId);
  if (!parsedId.success) return badRequest(response, 'Invalid aircraft ID.');
  const aircraft = await Aircraft.findOne({ _id: parsedId.data, organizationId: auth.organizationId }).lean();
  if (!aircraft) return response.status(404).json({ error: { code: 'AIRCRAFT_NOT_FOUND', message: 'Aircraft record not found.' } });
  response.status(200).json({ data: { ...aircraft, id: String(aircraft._id), organizationId: undefined } });
});

fleetRouter.patch('/aircraft/:aircraftId', requirePermission('fleet:write'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsedId = objectIdSchema.safeParse(request.params.aircraftId);
  const parsed = aircraftUpdateSchema.safeParse(request.body);
  if (!parsedId.success || !parsed.success || Object.keys(parsed.data ?? {}).length === 0) return badRequest(response, 'A valid aircraft ID and at least one valid field are required.', parsed.success ? undefined : parsed.error.flatten().fieldErrors);
  try {
    if (parsed.data.status === 'retired') {
      const assignedComponents = await Component.countDocuments({ organizationId: auth.organizationId, aircraftId: parsedId.data });
      if (assignedComponents > 0) return response.status(409).json({ error: { code: 'AIRCRAFT_HAS_ASSIGNED_COMPONENTS', message: 'Remove or retire assigned components before retiring this aircraft.' } });
    }
    const aircraft = await Aircraft.findOneAndUpdate(
      { _id: parsedId.data, organizationId: auth.organizationId },
      { $set: parsed.data },
      { new: true, runValidators: true },
    ).lean();
    if (!aircraft) return response.status(404).json({ error: { code: 'AIRCRAFT_NOT_FOUND', message: 'Aircraft record not found.' } });
    response.status(200).json({ data: { ...aircraft, id: String(aircraft._id), organizationId: undefined } });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 11000) return duplicateConflict(response, 'An aircraft with this tail number or serial number already exists in your organization.');
    throw error;
  }
});

fleetRouter.delete('/aircraft/:aircraftId', requirePermission('fleet:write'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsedId = objectIdSchema.safeParse(request.params.aircraftId);
  if (!parsedId.success) return badRequest(response, 'Invalid aircraft ID.');
  const aircraft = await Aircraft.findOne({ _id: parsedId.data, organizationId: auth.organizationId });
  if (!aircraft) return response.status(404).json({ error: { code: 'AIRCRAFT_NOT_FOUND', message: 'Aircraft record not found.' } });
  const assignedComponents = await Component.countDocuments({ organizationId: auth.organizationId, aircraftId: aircraft._id });
  if (assignedComponents > 0) return response.status(409).json({ error: { code: 'AIRCRAFT_HAS_ASSIGNED_COMPONENTS', message: 'Remove or retire assigned components before retiring this aircraft.' } });
  aircraft.status = 'retired';
  await aircraft.save();
  response.status(200).json({ data: { id: String(aircraft._id), status: aircraft.status } });
});

fleetRouter.get('/aircraft/:aircraftId/components', requirePermission('fleet:read'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsedId = objectIdSchema.safeParse(request.params.aircraftId);
  if (!parsedId.success) return badRequest(response, 'Invalid aircraft ID.');
  const aircraft = await Aircraft.findOne({ _id: parsedId.data, organizationId: auth.organizationId }).select('_id').lean();
  if (!aircraft) return response.status(404).json({ error: { code: 'AIRCRAFT_NOT_FOUND', message: 'Aircraft record not found.' } });
  const items = await Component.find({ organizationId: auth.organizationId, aircraftId: aircraft._id }).sort({ partNumber: 1 }).lean();
  response.status(200).json({ data: items.map((item) => ({ ...item, id: String(item._id), organizationId: undefined })) });
});

fleetRouter.post('/aircraft/:aircraftId/components', requirePermission('fleet:write'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsedId = objectIdSchema.safeParse(request.params.aircraftId);
  const parsed = componentCreateSchema.safeParse(request.body);
  if (!parsedId.success || !parsed.success) return badRequest(response, 'Invalid aircraft or component record.', parsed.success ? undefined : parsed.error.flatten().fieldErrors);
  const aircraft = await Aircraft.findOne({ _id: parsedId.data, organizationId: auth.organizationId, status: { $ne: 'retired' } }).select('_id').lean();
  if (!aircraft) return response.status(404).json({ error: { code: 'AIRCRAFT_NOT_FOUND', message: 'An active aircraft in this organization is required.' } });
  try {
    const component = await Component.create({
      ...parsed.data,
      organizationId: auth.organizationId,
      aircraftId: aircraft._id,
      status: parsed.data.status,
      installedAt: new Date(),
      removedAt: null,
    });
    response.status(201).json({ data: { ...component.toObject(), id: String(component._id), organizationId: undefined } });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 11000) return duplicateConflict(response, 'A component with this serial number already exists in your organization.');
    throw error;
  }
});

fleetRouter.get('/components', requirePermission('fleet:read'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsed = componentListQuerySchema.safeParse(request.query);
  if (!parsed.success) return badRequest(response, 'Invalid component query parameters.', parsed.error.flatten().fieldErrors);
  const { page, limit, search, status, category, sortBy, order } = parsed.data;
  const filter: Record<string, unknown> = { organizationId: auth.organizationId };
  if (status) filter.status = status;
  if (category) filter.category = category;
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ partNumber: regex }, { serialNumber: regex }, { manufacturer: regex }, { description: regex }, { category: regex }];
  }
  const [items, total] = await Promise.all([
    Component.find(filter).sort({ [sortBy]: order === 'asc' ? 1 : -1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Component.countDocuments(filter),
  ]);
  response.status(200).json({ data: items.map((item) => ({ ...item, id: String(item._id), organizationId: undefined })), meta: { page, limit, total, pages: Math.ceil(total / limit) } });
});

fleetRouter.patch('/components/:componentId', requirePermission('fleet:write'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsedId = objectIdSchema.safeParse(request.params.componentId);
  const parsed = componentUpdateSchema.safeParse(request.body);
  if (!parsedId.success || !parsed.success || Object.keys(parsed.data ?? {}).length === 0) return badRequest(response, 'A valid component ID and at least one valid field are required.', parsed.success ? undefined : parsed.error.flatten().fieldErrors);
  if (parsed.data.aircraftId) {
    const aircraft = await Aircraft.findOne({ _id: parsed.data.aircraftId, organizationId: auth.organizationId, status: { $ne: 'retired' } }).select('_id').lean();
    if (!aircraft) return response.status(404).json({ error: { code: 'AIRCRAFT_NOT_FOUND', message: 'The target aircraft was not found in this organization.' } });
  }
  const current = await Component.findOne({ _id: parsedId.data, organizationId: auth.organizationId });
  if (!current) return response.status(404).json({ error: { code: 'COMPONENT_NOT_FOUND', message: 'Component record not found.' } });
  if (parsed.data.status === 'installed' && parsed.data.aircraftId === null && current.aircraftId === null) return badRequest(response, 'An installed component must be assigned to an aircraft.');
  const previousStatus = current.status;
  if (parsed.data.aircraftId === null) {
    current.aircraftId = null;
    current.removedAt = new Date();
    if (current.status === 'installed') current.status = 'serviceable';
  }
  Object.assign(current, parsed.data);
  if (parsed.data.status === 'installed' && !current.aircraftId) return badRequest(response, 'An installed component must be assigned to an aircraft.');
  if (previousStatus === 'installed' && current.status !== 'installed') {
    current.removedAt = new Date();
    current.aircraftId = null;
  }
  if (current.status === 'retired') {
    current.aircraftId = null;
    current.removedAt = new Date();
  }
  if (previousStatus !== 'installed' && current.status === 'installed') current.installedAt = new Date();
  try {
    await current.save();
    response.status(200).json({ data: { ...current.toObject(), id: String(current._id), organizationId: undefined } });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 11000) return duplicateConflict(response, 'A component with this serial number already exists in your organization.');
    throw error;
  }
});

fleetRouter.delete('/components/:componentId', requirePermission('fleet:write'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsedId = objectIdSchema.safeParse(request.params.componentId);
  if (!parsedId.success) return badRequest(response, 'Invalid component ID.');
  const component = await Component.findOne({ _id: parsedId.data, organizationId: auth.organizationId });
  if (!component) return response.status(404).json({ error: { code: 'COMPONENT_NOT_FOUND', message: 'Component record not found.' } });
  component.status = 'retired';
  component.aircraftId = null;
  component.removedAt = new Date();
  await component.save();
  response.status(200).json({ data: { id: String(component._id), status: component.status } });
});
