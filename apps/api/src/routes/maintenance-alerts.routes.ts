import { Router, type Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermission } from '../middleware/authorize.js';
import { Aircraft } from '../models/aircraft.model.js';
import { Component } from '../models/component.model.js';
import { MaintenanceAlert } from '../models/maintenance-alert.model.js';
import { MaintenanceDueItem } from '../models/maintenance-due-item.model.js';
import { MaintenanceProgram } from '../models/maintenance-program.model.js';
import { calculateMaintenanceDue } from '../services/maintenance-planning.service.js';

export const maintenanceAlertsRouter = Router();
maintenanceAlertsRouter.use(authenticate);

const idSchema = z.string().regex(/^[a-f\d]{24}$/i);
const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  status: z.enum(['open', 'acknowledged', 'resolved']).optional(),
  severity: z.enum(['warning', 'high', 'critical']).optional(),
});
const evaluateSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(250).default(100),
}).strict();

function badRequest(response: Response, message: string, details?: unknown) {
  return response.status(400).json({ error: { code: 'VALIDATION_ERROR', message, ...(details ? { details } : {}) } });
}

function escalation(status: 'scheduled' | 'due_soon' | 'overdue', dueAt: Date | null) {
  if (status === 'due_soon') return { ruleCode: 'maintenance-due-soon' as const, severity: 'warning' as const, message: 'A scheduled maintenance item is approaching its due threshold.' };
  const overdueDays = dueAt ? Math.max(0, Math.floor((Date.now() - dueAt.getTime()) / 86_400_000)) : 0;
  if (overdueDays >= 7) return { ruleCode: 'maintenance-overdue' as const, severity: 'critical' as const, message: 'Maintenance is more than seven calendar days overdue. Escalate for management review.' };
  return { ruleCode: 'maintenance-overdue' as const, severity: 'high' as const, message: 'A maintenance item is overdue. Management review is required.' };
}

maintenanceAlertsRouter.post('/alerts/evaluate', requirePermission('maintenance:planning:manage'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsed = evaluateSchema.safeParse(request.body ?? {});
  if (!parsed.success) return badRequest(response, 'Invalid alert evaluation window.', parsed.error.flatten().fieldErrors);
  const { page, limit } = parsed.data;
  const organizationId = new mongoose.Types.ObjectId(auth.organizationId);
  const dueItems = await MaintenanceDueItem.find({ organizationId }).sort({ dueAt: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean();
  let created = 0;
  let refreshed = 0;
  let resolved = 0;
  const evaluatedAt = new Date();

  for (const item of dueItems) {
    const existing = await MaintenanceAlert.findOne({ organizationId, dueItemId: item._id });
    if (item.status === 'completed') {
      if (existing && existing.status !== 'resolved') {
        existing.status = 'resolved';
        existing.resolvedAt = evaluatedAt;
        await existing.save();
        resolved += 1;
      }
      continue;
    }
    const program = await MaintenanceProgram.findOne({ _id: item.programId, organizationId }).lean();
    const asset = item.assetType === 'aircraft'
      ? await Aircraft.findOne({ _id: item.assetId, organizationId, status: { $ne: 'retired' } }).lean()
      : await Component.findOne({ _id: item.assetId, organizationId, status: { $ne: 'retired' } }).lean();
    if (!program || !asset) {
      if (existing && existing.status !== 'resolved') {
        existing.status = 'resolved';
        existing.resolvedAt = evaluatedAt;
        await existing.save();
        resolved += 1;
      }
      continue;
    }
    const currentHours = item.assetType === 'aircraft'
      ? (asset as { totalAirframeHours: number }).totalAirframeHours
      : (asset as { timeSinceNewHours: number }).timeSinceNewHours;
    const currentCycles = item.assetType === 'aircraft'
      ? (asset as { totalCycles: number }).totalCycles
      : (asset as { cyclesSinceNew: number }).cyclesSinceNew;
    const calculation = calculateMaintenanceDue({
      program,
      baselineAt: item.baselineAt,
      baselineHours: item.baselineHours ?? null,
      baselineCycles: item.baselineCycles ?? null,
      currentHours,
      currentCycles,
      sourceUpdatedAt: asset.updatedAt ?? null,
      now: evaluatedAt,
    });
    if (calculation.status === 'scheduled') {
      if (existing && existing.status !== 'resolved') {
        existing.status = 'resolved';
        existing.resolvedAt = evaluatedAt;
        await existing.save();
        resolved += 1;
      }
      continue;
    }
    const rule = escalation(calculation.status, calculation.dueAt);
    const values = {
      programId: item.programId,
      assetType: item.assetType,
      assetId: item.assetId,
      assetLabel: 'tailNumber' in asset ? asset.tailNumber : asset.name,
      assetSerial: 'serialNumber' in asset ? asset.serialNumber : asset.serialNumber,
      ruleCode: rule.ruleCode,
      severity: rule.severity,
      message: rule.message,
      dueAt: calculation.dueAt,
      dueHours: calculation.dueHours,
      dueCycles: calculation.dueCycles,
      lastEvaluatedAt: evaluatedAt,
    };
    if (existing) {
      Object.assign(existing, values);
      if (existing.status === 'resolved') {
        existing.status = 'open';
        existing.resolvedAt = null;
        existing.acknowledgedAt = null;
        existing.acknowledgedBy = null;
      }
      await existing.save();
      refreshed += 1;
    } else {
      await MaintenanceAlert.create({ organizationId, dueItemId: item._id, ...values, status: 'open' });
      created += 1;
    }
  }

  const total = await MaintenanceDueItem.countDocuments({ organizationId });
  response.status(200).json({ data: { evaluated: dueItems.length, created, refreshed, resolved, page, limit, totalDueItems: total, hasMore: page * limit < total, evaluatedAt } });
});

maintenanceAlertsRouter.get('/alerts', requirePermission('maintenance:planning:manage'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsed = listSchema.safeParse(request.query);
  if (!parsed.success) return badRequest(response, 'Invalid maintenance alert filters.', parsed.error.flatten().fieldErrors);
  const { page, limit, status, severity } = parsed.data;
  const filter: Record<string, unknown> = { organizationId: auth.organizationId };
  if (status) filter.status = status;
  if (severity) filter.severity = severity;
  const [items, total] = await Promise.all([
    MaintenanceAlert.find(filter).sort({ status: 1, severity: -1, updatedAt: -1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    MaintenanceAlert.countDocuments(filter),
  ]);
  response.status(200).json({
    data: items.map((item) => ({ ...item, id: String(item._id), organizationId: undefined, dueItemId: String(item.dueItemId), assetId: String(item.assetId) })),
    meta: { page, limit, total, pages: Math.ceil(total / limit) },
  });
});

maintenanceAlertsRouter.post('/alerts/:alertId/acknowledge', requirePermission('maintenance:planning:manage'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsedId = idSchema.safeParse(request.params.alertId);
  if (!parsedId.success) return badRequest(response, 'A valid alert ID is required.');
  const alert = await MaintenanceAlert.findOne({ _id: parsedId.data, organizationId: auth.organizationId });
  if (!alert) return response.status(404).json({ error: { code: 'MAINTENANCE_ALERT_NOT_FOUND', message: 'Maintenance alert not found.' } });
  if (alert.status === 'resolved') return badRequest(response, 'A resolved alert cannot be acknowledged.');
  if (alert.status === 'acknowledged') return response.status(200).json({ data: { ...alert.toObject(), id: String(alert._id), organizationId: undefined } });
  alert.status = 'acknowledged';
  alert.acknowledgedBy = new mongoose.Types.ObjectId(auth.userId);
  alert.acknowledgedAt = new Date();
  await alert.save();
  response.status(200).json({ data: { ...alert.toObject(), id: String(alert._id), organizationId: undefined } });
});
