import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

const maintenanceDueItemSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    programId: { type: Schema.Types.ObjectId, ref: 'MaintenanceProgram', required: true, index: true },
    assetType: { type: String, enum: ['aircraft', 'component'], required: true },
    assetId: { type: Schema.Types.ObjectId, required: true, index: true },
    baselineAt: { type: Date, required: true },
    baselineHours: { type: Number, min: 0, default: null },
    baselineCycles: { type: Number, min: 0, default: null },
    dueAt: { type: Date, default: null },
    dueHours: { type: Number, min: 0, default: null },
    dueCycles: { type: Number, min: 0, default: null },
    status: { type: String, enum: ['scheduled', 'due_soon', 'overdue', 'completed'], default: 'scheduled', index: true },
    calculationSnapshot: {
      currentHours: { type: Number, min: 0, default: null },
      currentCycles: { type: Number, min: 0, default: null },
      sourceUpdatedAt: { type: Date, default: null },
      calculatedAt: { type: Date, required: true },
    },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

maintenanceDueItemSchema.index({ organizationId: 1, programId: 1, assetId: 1 }, { unique: true });
maintenanceDueItemSchema.index({ organizationId: 1, status: 1, dueAt: 1 });
maintenanceDueItemSchema.index({ organizationId: 1, assetType: 1, assetId: 1 });

export type MaintenanceDueItemDocument = InferSchemaType<typeof maintenanceDueItemSchema>;
export const MaintenanceDueItem =
  (models.MaintenanceDueItem as Model<MaintenanceDueItemDocument> | undefined) ??
  model<MaintenanceDueItemDocument>('MaintenanceDueItem', maintenanceDueItemSchema);
