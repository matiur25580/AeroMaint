import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

const componentSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    aircraftId: { type: Schema.Types.ObjectId, ref: 'Aircraft', default: null, index: true },
    partNumber: { type: String, required: true, trim: true, uppercase: true, maxlength: 80 },
    serialNumber: { type: String, required: true, trim: true, uppercase: true, maxlength: 80 },
    manufacturer: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, required: true, trim: true, maxlength: 240 },
    category: { type: String, required: true, trim: true, maxlength: 80 },
    status: { type: String, enum: ['serviceable', 'installed', 'unserviceable', 'repair', 'retired'], default: 'serviceable', index: true },
    position: { type: String, trim: true, maxlength: 100, default: '' },
    timeSinceNewHours: { type: Number, min: 0, default: 0 },
    cyclesSinceNew: { type: Number, min: 0, default: 0 },
    installedAt: { type: Date, default: null },
    removedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

componentSchema.index({ organizationId: 1, serialNumber: 1 }, { unique: true });
componentSchema.index({ organizationId: 1, aircraftId: 1, status: 1 });
componentSchema.index({ organizationId: 1, partNumber: 1 });

export type ComponentDocument = InferSchemaType<typeof componentSchema>;
export const Component = (models.Component as Model<ComponentDocument> | undefined) ?? model<ComponentDocument>('Component', componentSchema);
