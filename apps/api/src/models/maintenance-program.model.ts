import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

const maintenanceProgramSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    code: { type: String, required: true, trim: true, uppercase: true, maxlength: 40 },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 2000, default: '' },
    revision: { type: Number, required: true, min: 1, default: 1 },
    status: { type: String, enum: ['draft', 'active', 'retired'], default: 'draft', index: true },
    assetType: { type: String, enum: ['aircraft', 'component'], required: true, index: true },
    aircraftTypes: { type: [String], default: [] },
    componentCategories: { type: [String], default: [] },
    intervalDays: { type: Number, min: 1, max: 36500, default: null },
    intervalHours: { type: Number, min: 0.1, max: 100000, default: null },
    intervalCycles: { type: Number, min: 1, max: 10000000, validate: Number.isInteger, default: null },
    dueSoonDays: { type: Number, min: 0, max: 365, default: 30 },
    dueSoonHours: { type: Number, min: 0, max: 10000, default: 25 },
    dueSoonCycles: { type: Number, min: 0, max: 100000, default: 25 },
  },
  { timestamps: true },
);

maintenanceProgramSchema.index({ organizationId: 1, code: 1 }, { unique: true });
maintenanceProgramSchema.index({ organizationId: 1, status: 1, updatedAt: -1 });

export type MaintenanceProgramDocument = InferSchemaType<typeof maintenanceProgramSchema>;
export const MaintenanceProgram =
  (models.MaintenanceProgram as Model<MaintenanceProgramDocument> | undefined) ??
  model<MaintenanceProgramDocument>('MaintenanceProgram', maintenanceProgramSchema);
