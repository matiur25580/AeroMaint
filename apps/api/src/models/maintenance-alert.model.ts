import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

const maintenanceAlertSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, immutable: true },
    dueItemId: { type: Schema.Types.ObjectId, ref: 'MaintenanceDueItem', required: true, immutable: true },
    programId: { type: Schema.Types.ObjectId, ref: 'MaintenanceProgram', required: true, immutable: true },
    assetType: { type: String, enum: ['aircraft', 'component'], required: true, immutable: true },
    assetId: { type: Schema.Types.ObjectId, required: true, immutable: true },
    assetLabel: { type: String, required: true, maxlength: 120 },
    assetSerial: { type: String, required: true, maxlength: 120 },
    ruleCode: { type: String, enum: ['maintenance-due-soon', 'maintenance-overdue'], required: true },
    severity: { type: String, enum: ['warning', 'high', 'critical'], required: true, index: true },
    status: { type: String, enum: ['open', 'acknowledged', 'resolved'], default: 'open', index: true },
    message: { type: String, required: true, maxlength: 300 },
    dueAt: { type: Date, default: null },
    dueHours: { type: Number, default: null },
    dueCycles: { type: Number, default: null },
    acknowledgedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    acknowledgedAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
    lastEvaluatedAt: { type: Date, required: true },
  },
  { timestamps: true, versionKey: false },
);

maintenanceAlertSchema.index({ organizationId: 1, dueItemId: 1 }, { unique: true });
maintenanceAlertSchema.index({ organizationId: 1, status: 1, severity: 1, updatedAt: -1 });
maintenanceAlertSchema.index({ organizationId: 1, assetType: 1, assetId: 1, updatedAt: -1 });

export type MaintenanceAlertDocument = InferSchemaType<typeof maintenanceAlertSchema>;
export const MaintenanceAlert =
  (models.MaintenanceAlert as Model<MaintenanceAlertDocument> | undefined) ??
  model<MaintenanceAlertDocument>('MaintenanceAlert', maintenanceAlertSchema);
