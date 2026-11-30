import { Router, type Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermission } from '../middleware/authorize.js';
import { Aircraft } from '../models/aircraft.model.js';
import { Component } from '../models/component.model.js';
import { Finding } from '../models/finding.model.js';
import { Inspection } from '../models/inspection.model.js';
import { InspectionTemplate } from '../models/inspection-template.model.js';

export const inspectionRouter = Router();

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'A valid record ID is required.');
const assetTypes = ['aircraft', 'component'] as const;
const questionSchema = z.object({
  key: z.string().trim().min(1).max(60).regex(/^[a-zA-Z0-9_-]+$/),
  label: z.string().trim().min(2).max(240),
  responseType: z.enum(['pass_fail', 'number', 'text']),
  required: z.boolean().default(true),
  guidance: z.string().trim().max(1000).default(''),
  minValue: z.number().optional(),
  maxValue: z.number().optional(),
}).strict().superRefine((question, context) => {
  if (question.minValue !== undefined && question.maxValue !== undefined && question.minValue > question.maxValue) {
    context.addIssue({ code: 'custom', path: ['maxValue'], message: 'maxValue must be greater than or equal to minValue.' });
  }
});
const templateSchema = z.object({
  code: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).default(''),
  assetType: z.enum(assetTypes),
  revision: z.number().int().min(1).max(9999).default(1),
  status: z.enum(['draft', 'active']).default('draft'),
  questions: z.array(questionSchema).min(1).max(100),
}).strict().superRefine((template, context) => {
  const keys = template.questions.map((question) => question.key);
  if (new Set(keys).size !== keys.length) context.addIssue({ code: 'custom', path: ['questions'], message: 'Question keys must be unique within a template.' });
});
const templateListSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  assetType: z.enum(assetTypes).optional(),
  status: z.enum(['draft', 'active', 'retired']).optional(),
});
const inspectionCreateSchema = z.object({
  templateId: objectIdSchema,
  assetType: z.enum(assetTypes),
  assetId: objectIdSchema,
  notes: z.string().trim().max(3000).default(''),
}).strict();
const responseSchema = z.object({
  questionKey: z.string().trim().min(1).max(60),
  value: z.union([z.boolean(), z.number().finite(), z.string().max(2000)]).nullable(),
  comment: z.string().trim().max(1000).default(''),
}).strict();
const responseUpdateSchema = z.object({
  responses: z.array(responseSchema).max(100),
  notes: z.string().trim().max(3000).optional(),
}).strict();
const findingCreateSchema = z.object({
  reference: z.string().trim().max(60).default(''),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().min(3).max(3000),
  severity: z.enum(['low', 'medium', 'high', 'critical']),
}).strict();
const findingUpdateSchema = z.object({
  status: z.enum(['open', 'in_progress', 'resolved', 'deferred']).optional(),
  correctiveAction: z.string().trim().max(2000).optional(),
}).strict();

function badRequest(response: Response, message: string, details?: unknown) {
  response.status(400).json({ error: { code: 'VALIDATION_ERROR', message, ...(details ? { details } : {}) } });
}
function duplicateConflict(response: Response, message: string) {
  response.status(409).json({ error: { code: 'DUPLICATE_RECORD', message } });
}
function pageMeta(page: number, limit: number, total: number) {
  return { page, limit, total, pages: Math.ceil(total / limit) };
}

inspectionRouter.use(authenticate);

inspectionRouter.get('/templates', requirePermission('maintenance:read'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsed = templateListSchema.safeParse(request.query);
  if (!parsed.success) return badRequest(response, 'Invalid inspection-template query.', parsed.error.flatten().fieldErrors);
  const { page, limit, assetType, status } = parsed.data;
  const filter: Record<string, unknown> = { organizationId: auth.organizationId };
  if (assetType) filter.assetType = assetType;
  if (status) filter.status = status;
  const [items, total] = await Promise.all([
    InspectionTemplate.find(filter).sort({ updatedAt: -1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    InspectionTemplate.countDocuments(filter),
  ]);
  response.status(200).json({ data: items.map((item) => ({ ...item, id: String(item._id), organizationId: undefined })), meta: pageMeta(page, limit, total) });
});

inspectionRouter.post('/templates', requirePermission('maintenance:planning:manage'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsed = templateSchema.safeParse(request.body);
  if (!parsed.success) return badRequest(response, 'Invalid inspection template.', parsed.error.flatten().fieldErrors);
  try {
    const template = await InspectionTemplate.create({ ...parsed.data, organizationId: auth.organizationId });
    response.status(201).json({ data: { ...template.toObject(), id: String(template._id), organizationId: undefined } });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 11000) return duplicateConflict(response, 'This inspection template revision already exists in your organization.');
    throw error;
  }
});

inspectionRouter.post('/', requirePermission('maintenance:write'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsed = inspectionCreateSchema.safeParse(request.body);
  if (!parsed.success) return badRequest(response, 'Invalid inspection request.', parsed.error.flatten().fieldErrors);
  const template = await InspectionTemplate.findOne({ _id: parsed.data.templateId, organizationId: auth.organizationId, status: 'active' }).lean();
  if (!template) return response.status(404).json({ error: { code: 'INSPECTION_TEMPLATE_NOT_FOUND', message: 'An active inspection template in this organization is required.' } });
  if (template.assetType !== parsed.data.assetType) return badRequest(response, 'The asset type does not match the inspection template.');
  const asset = parsed.data.assetType === 'aircraft'
    ? await Aircraft.findOne({ _id: parsed.data.assetId, organizationId: auth.organizationId, status: { $ne: 'retired' } }).lean()
    : await Component.findOne({ _id: parsed.data.assetId, organizationId: auth.organizationId, status: { $ne: 'retired' } }).lean();
  if (!asset) return response.status(404).json({ error: { code: 'INSPECTION_ASSET_NOT_FOUND', message: 'Asset not found in this organization.' } });
  const inspection = await Inspection.create({
    organizationId: auth.organizationId,
    templateId: template._id,
    templateRevision: template.revision,
    assetType: parsed.data.assetType,
    assetId: new mongoose.Types.ObjectId(parsed.data.assetId),
    performedBy: auth.userId,
    notes: parsed.data.notes,
  });
  response.status(201).json({ data: { ...inspection.toObject(), id: String(inspection._id), organizationId: undefined } });
});

inspectionRouter.get('/', requirePermission('maintenance:read'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const query = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    status: z.enum(['in_progress', 'submitted']).optional(),
    assetType: z.enum(assetTypes).optional(),
  }).safeParse(request.query);
  if (!query.success) return badRequest(response, 'Invalid inspection query.', query.error.flatten().fieldErrors);
  const { page, limit, status, assetType } = query.data;
  const filter: Record<string, unknown> = { organizationId: auth.organizationId };
  if (status) filter.status = status;
  if (assetType) filter.assetType = assetType;
  const [items, total] = await Promise.all([
    Inspection.find(filter).sort({ createdAt: -1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Inspection.countDocuments(filter),
  ]);
  response.status(200).json({ data: items.map((item) => ({ ...item, id: String(item._id), organizationId: undefined })), meta: pageMeta(page, limit, total) });
});

inspectionRouter.patch('/:inspectionId/responses', requirePermission('maintenance:write'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const id = objectIdSchema.safeParse(request.params.inspectionId);
  const parsed = responseUpdateSchema.safeParse(request.body);
  if (!id.success || !parsed.success) return badRequest(response, 'Invalid inspection response update.', parsed.success ? undefined : parsed.error.flatten().fieldErrors);
  const inspection = await Inspection.findOne({ _id: id.data, organizationId: auth.organizationId, status: 'in_progress' });
  if (!inspection) return response.status(404).json({ error: { code: 'INSPECTION_NOT_FOUND', message: 'Editable inspection not found.' } });
  if (String(inspection.performedBy) !== auth.userId) return response.status(403).json({ error: { code: 'INSPECTION_OWNER_REQUIRED', message: 'Only the assigned inspector can update this inspection.' } });
  const template = await InspectionTemplate.findOne({ _id: inspection.templateId, organizationId: auth.organizationId }).lean();
  if (!template) return response.status(409).json({ error: { code: 'INSPECTION_TEMPLATE_MISSING', message: 'The inspection template is no longer available.' } });
  const questionMap = new Map(template.questions.map((question) => [question.key, question]));
  const seen = new Set<string>();
  for (const answer of parsed.data.responses) {
    const question = questionMap.get(answer.questionKey);
    if (!question || seen.has(answer.questionKey)) return badRequest(response, 'Responses contain an unknown or duplicate question key.');
    seen.add(answer.questionKey);
    if (answer.value !== null) {
      if (question.responseType === 'pass_fail' && typeof answer.value !== 'boolean') return badRequest(response, 'Pass/fail questions require a boolean response.');
      if (question.responseType === 'number' && (typeof answer.value !== 'number' || (question.minValue != null && answer.value < question.minValue) || (question.maxValue != null && answer.value > question.maxValue))) return badRequest(response, 'Numeric response is outside the allowed range.');
      if (question.responseType === 'text' && typeof answer.value !== 'string') return badRequest(response, 'Text questions require a string response.');
    }
  }
  inspection.set('responses', parsed.data.responses);
  if (parsed.data.notes !== undefined) inspection.notes = parsed.data.notes;
  await inspection.save();
  response.status(200).json({ data: { ...inspection.toObject(), id: String(inspection._id), organizationId: undefined } });
});

inspectionRouter.post('/:inspectionId/submit', requirePermission('maintenance:write'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const id = objectIdSchema.safeParse(request.params.inspectionId);
  if (!id.success) return badRequest(response, 'Invalid inspection ID.');
  const inspection = await Inspection.findOne({ _id: id.data, organizationId: auth.organizationId, status: 'in_progress' });
  if (!inspection) return response.status(404).json({ error: { code: 'INSPECTION_NOT_FOUND', message: 'Editable inspection not found.' } });
  if (String(inspection.performedBy) !== auth.userId) return response.status(403).json({ error: { code: 'INSPECTION_OWNER_REQUIRED', message: 'Only the assigned inspector can submit this inspection.' } });
  const template = await InspectionTemplate.findOne({ _id: inspection.templateId, organizationId: auth.organizationId }).lean();
  if (!template) return response.status(409).json({ error: { code: 'INSPECTION_TEMPLATE_MISSING', message: 'The inspection template is no longer available.' } });
  const responseMap = new Map(inspection.responses.map((answer) => [answer.questionKey, answer]));
  const missing = template.questions.filter((question) => question.required && (!responseMap.has(question.key) || responseMap.get(question.key)?.value == null));
  if (missing.length) return badRequest(response, 'Complete all required inspection questions before submission.', missing.map((question) => question.key));
  inspection.status = 'submitted';
  inspection.submittedAt = new Date();
  await inspection.save();
  response.status(200).json({ data: { ...inspection.toObject(), id: String(inspection._id), organizationId: undefined } });
});

inspectionRouter.get('/findings', requirePermission('maintenance:read'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const query = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    status: z.enum(['open', 'in_progress', 'resolved', 'deferred']).optional(),
    severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  }).safeParse(request.query);
  if (!query.success) return badRequest(response, 'Invalid findings query.', query.error.flatten().fieldErrors);
  const filter: Record<string, unknown> = { organizationId: auth.organizationId };
  if (query.data.status) filter.status = query.data.status;
  if (query.data.severity) filter.severity = query.data.severity;
  const [items, total] = await Promise.all([
    Finding.find(filter).sort({ createdAt: -1, _id: 1 }).skip((query.data.page - 1) * query.data.limit).limit(query.data.limit).lean(),
    Finding.countDocuments(filter),
  ]);
  response.status(200).json({ data: items.map((item) => ({ ...item, id: String(item._id), organizationId: undefined })), meta: pageMeta(query.data.page, query.data.limit, total) });
});

inspectionRouter.post('/:inspectionId/findings', requirePermission('maintenance:write'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const id = objectIdSchema.safeParse(request.params.inspectionId);
  const parsed = findingCreateSchema.safeParse(request.body);
  if (!id.success || !parsed.success) return badRequest(response, 'Invalid finding request.', parsed.success ? undefined : parsed.error.flatten().fieldErrors);
  const inspection = await Inspection.findOne({ _id: id.data, organizationId: auth.organizationId, status: 'submitted' }).lean();
  if (!inspection) return response.status(404).json({ error: { code: 'SUBMITTED_INSPECTION_NOT_FOUND', message: 'A submitted inspection in this organization is required.' } });
  const finding = await Finding.create({
    ...parsed.data,
    organizationId: auth.organizationId,
    inspectionId: inspection._id,
    assetType: inspection.assetType,
    assetId: inspection.assetId,
    reportedBy: auth.userId,
  });
  response.status(201).json({ data: { ...finding.toObject(), id: String(finding._id), organizationId: undefined } });
});

inspectionRouter.patch('/findings/:findingId', requirePermission('maintenance:write'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const id = objectIdSchema.safeParse(request.params.findingId);
  const parsed = findingUpdateSchema.safeParse(request.body);
  if (!id.success || !parsed.success || Object.keys(parsed.data ?? {}).length === 0) return badRequest(response, 'Invalid finding update.', parsed.success ? undefined : parsed.error.flatten().fieldErrors);
  const finding = await Finding.findOne({ _id: id.data, organizationId: auth.organizationId });
  if (!finding) return response.status(404).json({ error: { code: 'FINDING_NOT_FOUND', message: 'Finding not found.' } });
  if (parsed.data.status === 'resolved') finding.resolvedAt = new Date();
  if (parsed.data.status && parsed.data.status !== 'resolved') finding.resolvedAt = null;
  Object.assign(finding, parsed.data);
  await finding.save();
  response.status(200).json({ data: { ...finding.toObject(), id: String(finding._id), organizationId: undefined } });
});
