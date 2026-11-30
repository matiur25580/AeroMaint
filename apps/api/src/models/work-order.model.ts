import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

const taskSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 180 },
    instructions: { type: String, trim: true, maxlength: 2000, default: '' },
    status: { type: String, enum: ['pending', 'completed'], default: 'pending' },
    estimatedHours: { type: Number, min: 0, default: null },
    actualHours: { type: Number, min: 0, default: null },
    completedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    completedAt: { type: Date, default: null },
  },
  { _id: true },
);

const eventSchema = new Schema(
  {
    type: { type: String, required: true, maxlength: 60 },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    fromStatus: { type: String, default: null },
    toStatus: { type: String, default: null },
    details: { type: String, trim: true, maxlength: 1000, default: '' },
    createdAt: { type: Date, required: true, default: Date.now },
  },
  { _id: false },
);

const workOrderSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    number: { type: String, required: true, trim: true, maxlength: 40 },
    title: { type: String, required: true, trim: true, maxlength: 180 },
    description: { type: String, trim: true, maxlength: 4000, default: '' },
    priority: { type: String, enum: ['low', 'normal', 'high', 'urgent'], default: 'normal', index: true },
    assetType: { type: String, enum: ['aircraft', 'component'], required: true },
    assetId: { type: Schema.Types.ObjectId, required: true, index: true },
    dueItemId: { type: Schema.Types.ObjectId, ref: 'MaintenanceDueItem', default: null },
    status: { type: String, enum: ['draft', 'open', 'assigned', 'in_progress', 'awaiting_review', 'approved', 'closed', 'cancelled'], default: 'draft', index: true },
    assignedTo: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    tasks: { type: [taskSchema], default: [] },
    review: {
      reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      decision: { type: String, enum: ['approved', 'rejected', null], default: null },
      notes: { type: String, trim: true, maxlength: 2000, default: '' },
      reviewedAt: { type: Date, default: null },
    },
    events: { type: [eventSchema], default: [] },
    openedAt: { type: Date, default: null },
    startedAt: { type: Date, default: null },
    submittedAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
  },
  { timestamps: true },
);

workOrderSchema.index({ organizationId:  1, number: 1 }, { unique: true });
workOrderSchema.index({ organizationId: 1, status: 1, priority: 1, updatedAt: -1 });
workOrderSchema.index({ organizationId: 1, assetType: 1, assetId: 1, createdAt: -1 });

export type WorkOrderDocument = InferSchemaType<typeof workOrderSchema>;
export const WorkOrder =
  (models.WorkOrder as Model<WorkOrderDocument> | undefined) ??
  model<WorkOrderDocument>('WorkOrder', workOrderSchema);
