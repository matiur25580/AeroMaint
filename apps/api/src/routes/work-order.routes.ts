import { Router, type Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermission } from '../middleware/authorize.js';
import { Aircraft } from '../models/aircraft.model.js';
import { Component } from '../models/component.model.js';
import { MaintenanceDueItem } from '../models/maintenance-due-item.model.js';
import { Membership } from '../models/membership.model.js';
import { WorkOrder, type WorkOrderDocument } from '../models/work-order.model.js';
import { InventoryLot } from '../models/inventory-lot.model.js';
import { PartCatalog } from '../models/part-catalog.model.js';
import { StockMovement } from '../models/stock-movement.model.js';
import { WorkOrderMaterial } from '../models/work-order-material.model.js';
import { MaintenanceRecord } from '../models/maintenance-record.model.js';

export const workOrderRouter = Router();

const idSchema = z.string().regex(/^[a-f\d]{24}$/i);
const taskInput = z.object({
  title: z.string().trim().min(2).max(180),
  instructions: z.string().trim().max(2000).default(''),
  estimatedHours: z.number().min(0).max(10000).nullable().optional(),
}).strict();
const createSchema = z.object({
  title: z.string().trim().min(3).max(180),
  description: z.string().trim().max(4000).default(''),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
  assetType: z.enum(['aircraft', 'component']),
  assetId: idSchema,
  dueItemId: idSchema.nullable().optional(),
  tasks: z.array(taskInput).min(1).max(100),
}).strict();
const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['draft', 'open', 'assigned', 'in_progress', 'awaiting_review', 'approved', 'closed', 'cancelled']).optional(),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
  assetType: z.enum(['aircraft', 'component']).optional(),
  assignedTo: idSchema.optional(),
  search: z.string().trim().max(100).optional(),
});
const assignmentSchema = z.object({ userId: idSchema }).strict();
const taskUpdateSchema = z.object({ status: z.enum(['pending', 'completed']), actualHours: z.number().min(0).max(10000).nullable().optional() }).strict();
const reviewSchema = z.object({ decision: z.enum(['approved', 'rejected']), notes: z.string().trim().min(3).max(2000) }).strict();
const reserveMaterialSchema = z.object({ lotId: idSchema, quantity: z.number().int().min(1).max(10000), notes: z.string().trim().max(500).default('') }).strict();

function badRequest(response: Response, message: string, details?: unknown) {
  response.status(400).json({ error: { code: 'VALIDATION_ERROR', message, ...(details ? { details } : {}) } });
}
function notFound(response: Response) {
  response.status(404).json({ error: { code: 'WORK_ORDER_NOT_FOUND', message: 'Work order not found in this organization.' } });
}
function serialize(order: mongoose.HydratedDocument<WorkOrderDocument> | Record<string, unknown>) {
  const document = order as unknown as { toObject?: () => unknown };
  const value = (typeof document.toObject === 'function' ? document.toObject() : order) as Record<string, unknown>;
  return { ...value, id: String(value._id), organizationId: undefined, assetId: String(value.assetId), assignedTo: value.assignedTo ? String(value.assignedTo) : null, createdBy: String(value.createdBy) };
}
function addEvent(order: mongoose.HydratedDocument<WorkOrderDocument>, actorId: string, type: string, details = '', fromStatus: string | null = null, toStatus: string | null = null) {
  order.events.push({ actorId: new mongoose.Types.ObjectId(actorId), type, details, fromStatus, toStatus, createdAt: new Date() });
}

workOrderRouter.use(authenticate);

workOrderRouter.post('/', requirePermission('maintenance:planning:manage'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsed = createSchema.safeParse(request.body);
  if (!parsed.success) return badRequest(response, 'Invalid work order.', parsed.error.flatten().fieldErrors);
  const asset = parsed.data.assetType === 'aircraft'
    ? await Aircraft.findOne({ _id: parsed.data.assetId, organizationId: auth.organizationId, status: { $ne: 'retired' } }).select('_id').lean()
    : await Component.findOne({ _id: parsed.data.assetId, organizationId: auth.organizationId, status: { $ne: 'retired' } }).select('_id').lean();
  if (!asset) return response.status(404).json({ error: { code: 'ASSET_NOT_FOUND', message: 'The asset was not found in this organization.' } });
  if (parsed.data.dueItemId) {
    const due = await MaintenanceDueItem.findOne({ _id: parsed.data.dueItemId, organizationId: auth.organizationId, assetType: parsed.data.assetType, assetId: parsed.data.assetId }).select('_id').lean();
    if (!due) return badRequest(response, 'The due item must belong to the selected asset and organization.');
  }
  const orderId = new mongoose.Types.ObjectId();
  const number = `WO-${new Date().getUTCFullYear()}-${orderId.toHexString().toUpperCase()}`;
  const order = await WorkOrder.create({
    _id: orderId,
    ...parsed.data,
    organizationId: auth.organizationId,
    number,
    createdBy: auth.userId,
    status: 'draft',
    tasks: parsed.data.tasks.map((task) => ({ ...task, estimatedHours: task.estimatedHours ?? null })),
    events: [{ actorId: auth.userId, type: 'created', details: 'Work order created as draft.' }],
  });
  response.status(201).json({ data: serialize(order) });
});

workOrderRouter.get('/', requirePermission('maintenance:read'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const parsed = listSchema.safeParse(request.query);
  if (!parsed.success) return badRequest(response, 'Invalid work order query.', parsed.error.flatten().fieldErrors);
  const { page, limit, status, priority, assetType, assignedTo, search } = parsed.data;
  const filter: Record<string, unknown> = { organizationId: auth.organizationId };
  if (status) filter.status = status;
  if (priority) filter.priority = priority;
  if (assetType) filter.assetType = assetType;
  if (auth.role === 'technician') filter.assignedTo = auth.userId;
  else if (assignedTo) filter.assignedTo = assignedTo;
  if (search) filter.$or = [{ number: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } }, { title: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } }];
  const [items, total] = await Promise.all([
    WorkOrder.find(filter).sort({ updatedAt: -1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    WorkOrder.countDocuments(filter),
  ]);
  response.status(200).json({ data: items.map(serialize), meta: { page, limit, total, pages: Math.ceil(total / limit) } });
});

workOrderRouter.get('/:workOrderId', requirePermission('maintenance:read'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const id = idSchema.safeParse(request.params.workOrderId);
  if (!id.success) return badRequest(response, 'Invalid work order ID.');
  const filter: Record<string, unknown> = { _id: id.data, organizationId: auth.organizationId };
  if (auth.role === 'technician') filter.assignedTo = auth.userId;
  const order = await WorkOrder.findOne(filter).lean();
  if (!order) return notFound(response);
  response.status(200).json({ data: serialize(order) });
});

workOrderRouter.get('/:workOrderId/material-reservations', requirePermission('maintenance:read'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const id = idSchema.safeParse(request.params.workOrderId);
  if (!id.success) return badRequest(response, 'Invalid work order ID.');
  const orderFilter: Record<string, unknown> = { _id: id.data, organizationId: auth.organizationId };
  if (auth.role === 'technician') orderFilter.assignedTo = auth.userId;
  const order = await WorkOrder.findOne(orderFilter).select('_id').lean();
  if (!order) return notFound(response);
  const items = await WorkOrderMaterial.find({ organizationId: auth.organizationId, workOrderId: order._id })
    .populate('partId', 'partNumber description manufacturer')
    .populate('lotId', 'lotNumber serialNumber expiryDate condition locationId')
    .sort({ createdAt: 1 }).lean();
  response.status(200).json({ data: items.map((item) => ({ ...item, id: String(item._id), organizationId: undefined })) });
});

workOrderRouter.post('/:workOrderId/material-reservations', requirePermission('maintenance:planning:manage'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const id = idSchema.safeParse(request.params.workOrderId);
  const parsed = reserveMaterialSchema.safeParse(request.body);
  if (!id.success || !parsed.success) return badRequest(response, 'Provide a valid work order, serviceable stock lot and positive quantity.', parsed.success ? undefined : parsed.error.flatten().fieldErrors);
  const order = await WorkOrder.findOne({ _id: id.data, organizationId: auth.organizationId });
  if (!order) return notFound(response);
  if (!['open', 'assigned'].includes(order.status)) return badRequest(response, 'Materials can only be reserved for open or assigned work orders.');
  const lot = await InventoryLot.findOne({
    _id: parsed.data.lotId, organizationId: auth.organizationId, condition: 'serviceable',
    $or: [{ expiryDate: null }, { expiryDate: { $gt: new Date() } }],
  }).lean();
  if (!lot) return response.status(404).json({ error: { code: 'SERVICEABLE_LOT_NOT_FOUND', message: 'A non-expired serviceable stock lot in this organization is required.' } });
  const part = await PartCatalog.findOne({ _id: lot.partId, organizationId: auth.organizationId, status: 'active' }).select('_id serialControlled').lean();
  if (!part) return response.status(409).json({ error: { code: 'PART_UNAVAILABLE', message: 'The part is not active in this organization.' } });
  if (part.serialControlled && parsed.data.quantity !== 1) return badRequest(response, 'Serialized parts must be reserved one unit at a time.');
  const reservedLot = await InventoryLot.findOneAndUpdate({
    _id: lot._id, organizationId: auth.organizationId, condition: 'serviceable',
    $or: [{ expiryDate: null }, { expiryDate: { $gt: new Date() } }],
    $expr: { $lte: [{ $add: ['$quantityReserved', parsed.data.quantity] }, '$quantityOnHand'] },
  }, { $inc: { quantityReserved: parsed.data.quantity } }, { new: true });
  if (!reservedLot) return response.status(409).json({ error: { code: 'INSUFFICIENT_AVAILABLE_STOCK', message: 'The selected lot no longer has enough available serviceable stock.' } });
  let createdReservationId: mongoose.Types.ObjectId | null = null;
  try {
    const reservation = await WorkOrderMaterial.create({
      organizationId: auth.organizationId, workOrderId: order._id, partId: lot.partId, lotId: lot._id,
      quantity: parsed.data.quantity, status: 'reserved', reservedBy: auth.userId, reservedAt: new Date(),
      events: [{ type: 'reserved', actorId: auth.userId, quantity: parsed.data.quantity, occurredAt: new Date(), notes: parsed.data.notes }],
    });
    createdReservationId = reservation._id;
    addEvent(order, auth.userId, 'material_reserved', 'Reserved ' + parsed.data.quantity + ' unit(s) from lot ' + lot.lotNumber + '.');
    await order.save();
    response.status(201).json({ data: { ...reservation.toObject(), id: String(reservation._id), organizationId: undefined } });
  } catch (error) {
    if (createdReservationId) await WorkOrderMaterial.deleteOne({ _id: createdReservationId, organizationId: auth.organizationId });
    await InventoryLot.updateOne({ _id: lot._id, organizationId: auth.organizationId }, { $inc: { quantityReserved: -parsed.data.quantity } });
    throw error;
  }
});

workOrderRouter.post('/:workOrderId/material-reservations/:reservationId/issue', requirePermission('maintenance:write'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const id = idSchema.safeParse(request.params.workOrderId);
  const reservationId = idSchema.safeParse(request.params.reservationId);
  if (!id.success || !reservationId.success) return badRequest(response, 'Invalid work order or reservation ID.');
  const order = await WorkOrder.findOne({ _id: id.data, organizationId: auth.organizationId });
  if (!order) return notFound(response);
  if (!['assigned', 'in_progress'].includes(order.status)) return badRequest(response, 'Parts can only be issued to an assigned or in-progress work order.');
  if (auth.role === 'technician' && String(order.assignedTo) !== auth.userId) return notFound(response);
  const reservation = await WorkOrderMaterial.findOneAndUpdate({
    _id: reservationId.data, organizationId: auth.organizationId, workOrderId: order._id, status: 'reserved',
  }, { $set: { status: 'issuing' } }, { new: true });
  if (!reservation) return response.status(409).json({ error: { code: 'RESERVATION_NOT_ISSUABLE', message: 'Only an active reservation can be issued.' } });
  const lot = await InventoryLot.findOneAndUpdate({
    _id: reservation.lotId, organizationId: auth.organizationId, condition: 'serviceable',
    $or: [{ expiryDate: null }, { expiryDate: { $gt: new Date() } }],
    quantityReserved: { $gte: reservation.quantity }, quantityOnHand: { $gte: reservation.quantity },
  }, { $inc: { quantityReserved: -reservation.quantity, quantityOnHand: -reservation.quantity } }, { new: true });
  if (!lot) {
    await WorkOrderMaterial.updateOne({ _id: reservation._id, status: 'issuing' }, { $set: { status: 'reserved' } });
    return response.status(409).json({ error: { code: 'LOT_BALANCE_CHANGED', message: 'The lot balance changed; the reservation remains active.' } });
  }
  let movementRecorded = false;
  try {
    await StockMovement.create({
      organizationId: auth.organizationId, partId: reservation.partId, lotId: reservation.lotId,
      type: 'issue', quantity: reservation.quantity, fromLocationId: lot.locationId, toLocationId: null,
      referenceType: 'work_order', referenceId: order._id,
      notes: 'Issued against work order ' + order.number, performedBy: auth.userId, occurredAt: new Date(),
    });
    movementRecorded = true;
    const issued = await WorkOrderMaterial.findOneAndUpdate({ _id: reservation._id, status: 'issuing' }, {
      $set: { status: 'issued', issuedBy: auth.userId, issuedAt: new Date() },
      $push: { events: { type: 'issued', actorId: auth.userId, quantity: reservation.quantity, occurredAt: new Date(), notes: 'Issued to work order ' + order.number } },
    }, { new: true });
    if (!issued) throw new Error('Reservation issue state could not be finalized.');
    addEvent(order, auth.userId, 'material_issued', 'Issued ' + reservation.quantity + ' unit(s) to work order ' + order.number + '.');
    await order.save();
    response.status(200).json({ data: { ...issued.toObject(), id: String(issued._id), organizationId: undefined } });
  } catch (error) {
    if (!movementRecorded) {
      await InventoryLot.updateOne({ _id: lot._id, organizationId: auth.organizationId }, { $inc: { quantityReserved: reservation.quantity, quantityOnHand: reservation.quantity } });
      await WorkOrderMaterial.updateOne({ _id: reservation._id, status: 'issuing' }, { $set: { status: 'reserved' } });
    }
    throw error;
  }
});

workOrderRouter.post('/:workOrderId/material-reservations/:reservationId/release', requirePermission('maintenance:planning:manage'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const id = idSchema.safeParse(request.params.workOrderId);
  const reservationId = idSchema.safeParse(request.params.reservationId);
  if (!id.success || !reservationId.success) return badRequest(response, 'Invalid work order or reservation ID.');
  const order = await WorkOrder.findOne({ _id: id.data, organizationId: auth.organizationId });
  if (!order) return notFound(response);
  const reservation = await WorkOrderMaterial.findOneAndUpdate({
    _id: reservationId.data, organizationId: auth.organizationId, workOrderId: order._id, status: 'reserved',
  }, { $set: { status: 'releasing' } }, { new: true });
  if (!reservation) return response.status(409).json({ error: { code: 'RESERVATION_NOT_RELEASABLE', message: 'Only an active reservation can be released.' } });
  const lot = await InventoryLot.findOneAndUpdate({
    _id: reservation.lotId, organizationId: auth.organizationId, quantityReserved: { $gte: reservation.quantity },
  }, { $inc: { quantityReserved: -reservation.quantity } }, { new: true });
  if (!lot) {
    await WorkOrderMaterial.updateOne({ _id: reservation._id, status: 'releasing' }, { $set: { status: 'reserved' } });
    return response.status(409).json({ error: { code: 'LOT_RESERVATION_BALANCE_CHANGED', message: 'The lot reservation balance changed; no release was recorded.' } });
  }
  const released = await WorkOrderMaterial.findOneAndUpdate({ _id: reservation._id, status: 'releasing' }, {
    $set: { status: 'released', releasedBy: auth.userId, releasedAt: new Date() },
    $push: { events: { type: 'released', actorId: auth.userId, quantity: reservation.quantity, occurredAt: new Date(), notes: 'Reservation released' } },
  }, { new: true });
  if (!released) {
    await InventoryLot.updateOne({ _id: lot._id, organizationId: auth.organizationId }, { $inc: { quantityReserved: reservation.quantity } });
    await WorkOrderMaterial.updateOne({ _id: reservation._id, status: 'releasing' }, { $set: { status: 'reserved' } });
    return response.status(409).json({ error: { code: 'RESERVATION_RELEASE_CONFLICT', message: 'Reservation state changed; no release was finalized.' } });
  }
  addEvent(order, auth.userId, 'material_reservation_released', 'Released ' + reservation.quantity + ' reserved unit(s).');
  await order.save();
  response.status(200).json({ data: { ...released?.toObject(), id: String(released?._id), organizationId: undefined } });
});

workOrderRouter.post('/:workOrderId/open', requirePermission('maintenance:planning:manage'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const id = idSchema.safeParse(request.params.workOrderId);
  if (!id.success) return badRequest(response, 'Invalid work order ID.');
  const order = await WorkOrder.findOne({ _id: id.data, organizationId: auth.organizationId });
  if (!order) return notFound(response);
  if (order.status !== 'draft') return badRequest(response, 'Only draft work orders can be opened.');
  order.status = 'open';
  order.openedAt = new Date();
  addEvent(order, auth.userId, 'opened', 'Work order released for assignment.', 'draft', 'open');
  await order.save();
  response.status(200).json({ data: serialize(order) });
});

workOrderRouter.post('/:workOrderId/assign', requirePermission('maintenance:planning:manage'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const id = idSchema.safeParse(request.params.workOrderId);
  const parsed = assignmentSchema.safeParse(request.body);
  if (!id.success || !parsed.success) return badRequest(response, 'A valid work order ID and technician user ID are required.');
  const order = await WorkOrder.findOne({ _id: id.data, organizationId: auth.organizationId });
  if (!order) return notFound(response);
  if (!['open', 'assigned'].includes(order.status)) return badRequest(response, 'Only open or assigned work orders can be assigned.');
  const member = await Membership.findOne({ organizationId: auth.organizationId, userId: parsed.data.userId, status: 'active', role: 'technician' }).select('_id').lean();
  if (!member) return badRequest(response, 'The assignee must be an active technician in this organization.');
  const previous = order.assignedTo ? String(order.assignedTo) : null;
  order.assignedTo = new mongoose.Types.ObjectId(parsed.data.userId);
  order.status = 'assigned';
  addEvent(order, auth.userId, 'assigned', `Assigned to technician ${parsed.data.userId}.`, previous ? 'assigned' : 'open', 'assigned');
  await order.save();
  response.status(200).json({ data: serialize(order) });
});

workOrderRouter.post('/:workOrderId/start', requirePermission('maintenance:write'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const id = idSchema.safeParse(request.params.workOrderId);
  if (!id.success) return badRequest(response, 'Invalid work order ID.');
  const order = await WorkOrder.findOne({ _id: id.data, organizationId: auth.organizationId, assignedTo: auth.userId });
  if (!order) return notFound(response);
  if (order.status !== 'assigned') return badRequest(response, 'Only assigned work orders can be started.');
  order.status = 'in_progress';
  order.startedAt = new Date();
  addEvent(order, auth.userId, 'started', '', 'assigned', 'in_progress');
  await order.save();
  response.status(200).json({ data: serialize(order) });
});

workOrderRouter.patch('/:workOrderId/tasks/:taskId', requirePermission('maintenance:write'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const id = idSchema.safeParse(request.params.workOrderId);
  const taskId = idSchema.safeParse(request.params.taskId);
  const parsed = taskUpdateSchema.safeParse(request.body);
  if (!id.success || !taskId.success || !parsed.success) return badRequest(response, 'Invalid task update.', parsed.success ? undefined : parsed.error.flatten().fieldErrors);
  const order = await WorkOrder.findOne({ _id: id.data, organizationId: auth.organizationId, assignedTo: auth.userId, status: 'in_progress' });
  if (!order) return notFound(response);
  const task = order.tasks.id(taskId.data);
  if (!task) return response.status(404).json({ error: { code: 'TASK_NOT_FOUND', message: 'Work order task not found.' } });
  task.status = parsed.data.status;
  if (parsed.data.status === 'completed') {
    task.actualHours = parsed.data.actualHours ?? null;
    task.completedBy = new mongoose.Types.ObjectId(auth.userId);
    task.completedAt = new Date();
  } else {
    task.actualHours = null;
    task.completedBy = null;
    task.completedAt = null;
  }
  addEvent(order, auth.userId, parsed.data.status === 'completed' ? 'task_completed' : 'task_reopened', task.title);
  await order.save();
  response.status(200).json({ data: serialize(order) });
});

workOrderRouter.post('/:workOrderId/submit-review', requirePermission('maintenance:write'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const id = idSchema.safeParse(request.params.workOrderId);
  if (!id.success) return badRequest(response, 'Invalid work order ID.');
  const order = await WorkOrder.findOne({ _id: id.data, organizationId: auth.organizationId, assignedTo: auth.userId });
  if (!order) return notFound(response);
  if (order.status !== 'in_progress') return badRequest(response, 'Only in-progress work orders can be submitted for review.');
  if (order.tasks.some((task) => task.status !== 'completed')) return badRequest(response, 'Complete every task before submitting the work order for review.');
  order.status = 'awaiting_review';
  order.submittedAt = new Date();
  addEvent(order, auth.userId, 'submitted_for_review', '', 'in_progress', 'awaiting_review');
  await order.save();
  response.status(200).json({ data: serialize(order) });
});

workOrderRouter.post('/:workOrderId/review', requirePermission('maintenance:planning:manage'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const id = idSchema.safeParse(request.params.workOrderId);
  const parsed = reviewSchema.safeParse(request.body);
  if (!id.success || !parsed.success) return badRequest(response, 'Invalid review request.', parsed.success ? undefined : parsed.error.flatten().fieldErrors);
  const order = await WorkOrder.findOne({ _id: id.data, organizationId: auth.organizationId });
  if (!order) return notFound(response);
  if (order.status !== 'awaiting_review') return badRequest(response, 'Only work orders awaiting review can be reviewed.');
  if (String(order.createdBy) === auth.userId || (order.assignedTo && String(order.assignedTo) === auth.userId)) {
    return response.status(403).json({ error: { code: 'INDEPENDENT_REVIEW_REQUIRED', message: 'The work order creator and assigned technician cannot approve or reject their own work.' } });
  }
  const previous = order.status;
  order.review = { reviewedBy: new mongoose.Types.ObjectId(auth.userId), decision: parsed.data.decision, notes: parsed.data.notes, reviewedAt: new Date() };
  order.status = parsed.data.decision === 'approved' ? 'approved' : 'in_progress';
  addEvent(order, auth.userId, parsed.data.decision === 'approved' ? 'approved' : 'rejected', parsed.data.notes, previous, order.status);
  await order.save();
  response.status(200).json({ data: serialize(order) });
});

workOrderRouter.post('/:workOrderId/close', requirePermission('maintenance:planning:manage'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const id = idSchema.safeParse(request.params.workOrderId);
  if (!id.success) return badRequest(response, 'Invalid work order ID.');
  const order = await WorkOrder.findOne({ _id: id.data, organizationId: auth.organizationId });
  if (!order) return notFound(response);
  if (!['approved', 'closed'].includes(order.status)) return badRequest(response, 'Only approved work orders can be closed.');
  if (order.status === 'approved' && (String(order.createdBy) === auth.userId || (order.assignedTo && String(order.assignedTo) === auth.userId))) {
    return response.status(403).json({ error: { code: 'INDEPENDENT_REVIEW_REQUIRED', message: 'The creator and assigned technician cannot close their own work order.' } });
  }
  if (order.status === 'approved') {
    const outstanding = await WorkOrderMaterial.exists({ organizationId: auth.organizationId, workOrderId: order._id, status: { $in: ['reserved', 'issuing', 'releasing'] } });
    if (outstanding) return badRequest(response, 'Release or issue every reserved material before closing the work order.');
    order.status = 'closed';
    order.closedAt = new Date();
    addEvent(order, auth.userId, 'closed', 'Approved maintenance work order closed.', 'approved', 'closed');
    await order.save();
  }
  if (order.dueItemId) await MaintenanceDueItem.updateOne({ _id: order.dueItemId, organizationId: auth.organizationId }, { $set: { status: 'completed', completedAt: order.closedAt ?? new Date() } });
  if (!order.review?.reviewedBy || !order.review?.reviewedAt) return response.status(409).json({ error: { code: 'REVIEW_SNAPSHOT_MISSING', message: 'An approved independent review is required before recording maintenance history.' } });
  let record = await MaintenanceRecord.findOne({ organizationId: auth.organizationId, workOrderId: order._id });
  if (!record) {
    const asset = order.assetType === 'aircraft'
      ? await Aircraft.findOne({ _id: order.assetId, organizationId: auth.organizationId }).lean()
      : await Component.findOne({ _id: order.assetId, organizationId: auth.organizationId }).lean();
    if (!asset) return response.status(409).json({ error: { code: 'MAINTENANCE_ASSET_UNAVAILABLE', message: 'The asset snapshot cannot be created because the source asset is unavailable.' } });
    const lastCloseEvent = [...order.events].reverse().find((event) => event.type === 'closed');
    const usageSnapshot = order.assetType === 'aircraft'
      ? { airframeHours: (asset as { totalAirframeHours: number }).totalAirframeHours, aircraftCycles: (asset as { totalCycles: number }).totalCycles }
      : { componentHours: (asset as { timeSinceNewHours: number }).timeSinceNewHours, componentCycles: (asset as { cyclesSinceNew: number }).cyclesSinceNew };
    try {
      record = await MaintenanceRecord.create({
        organizationId: auth.organizationId, workOrderId: order._id, workOrderNumber: order.number,
        title: order.title, description: order.description, priority: order.priority,
        assetType: order.assetType, assetId: order.assetId,
        assetLabel: order.assetType === 'aircraft' ? (asset as { tailNumber: string }).tailNumber : (asset as { partNumber: string }).partNumber,
        assetSerial: order.assetType === 'aircraft' ? (asset as { serialNumber: string }).serialNumber : (asset as { serialNumber: string }).serialNumber,
        dueItemId: order.dueItemId, assignedTo: order.assignedTo,
        tasks: order.tasks.map((task) => ({ title: task.title, instructions: task.instructions, estimatedHours: task.estimatedHours, actualHours: task.actualHours, completedBy: task.completedBy, completedAt: task.completedAt })),
        totalActualHours: order.tasks.reduce((sum, task) => sum + (task.actualHours ?? 0), 0),
        reviewedBy: order.review.reviewedBy, reviewNotes: order.review.notes, reviewedAt: order.review.reviewedAt,
        closedBy: lastCloseEvent?.actorId ?? auth.userId, closedAt: order.closedAt ?? new Date(), usageSnapshot,
      });
    } catch (error) {
      if (!(error && typeof error === 'object' && 'code' in error && error.code === 11000)) throw error;
      record = await MaintenanceRecord.findOne({ organizationId: auth.organizationId, workOrderId: order._id });
      if (!record) throw error;
    }
  }
  response.status(200).json({ data: { ...serialize(order), maintenanceRecordId: String(record._id) } });
});

workOrderRouter.post('/:workOrderId/cancel', requirePermission('maintenance:planning:manage'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;
  const id = idSchema.safeParse(request.params.workOrderId);
  if (!id.success) return badRequest(response, 'Invalid work order ID.');
  const order = await WorkOrder.findOne({ _id: id.data, organizationId: auth.organizationId });
  if (!order) return notFound(response);
  if (!['draft', 'open', 'assigned'].includes(order.status)) return badRequest(response, 'Only draft, open, or assigned work orders can be cancelled.');
  const outstanding = await WorkOrderMaterial.exists({ organizationId: auth.organizationId, workOrderId: order._id, status: { $in: ['reserved', 'issuing', 'releasing'] } });
  if (outstanding) return badRequest(response, 'Release every reserved material before cancelling the work order.');
  const previous = order.status;
  order.status = 'cancelled';
  order.cancelledAt = new Date();
  addEvent(order, auth.userId, 'cancelled', '', previous, 'cancelled');
  await order.save();
  response.status(200).json({ data: serialize(order) });
});
