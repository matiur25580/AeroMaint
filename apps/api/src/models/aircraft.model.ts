import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

const aircraftSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    tailNumber: { type: String, required: true, trim: true, uppercase: true, maxlength: 20 },
    serialNumber: { type: String, required: true, trim: true, uppercase: true, maxlength: 80 },
    manufacturer: { type: String, required: true, trim: true, maxlength: 100 },
    model: { type: String, required: true, trim: true, maxlength: 100 },
    aircraftType: { type: String, required: true, trim: true, maxlength: 80 },
    manufactureYear: { type: Number, min: 1900, max: 2100 },
    status: { type: String, enum: ['active', 'maintenance', 'grounded', 'retired'], default: 'active', index: true },
    totalAirframeHours: { type: Number, min: 0, default: 0 },
    totalCycles: { type: Number, min: 0, default: 0 },
    baseLocation: { type: String, trim: true, maxlength: 160, default: '' },
    notes: { type: String, trim: true, maxlength: 2000, default: '' },
  },
  { timestamps: true },
);

aircraftSchema.index({ organizationId: 1, tailNumber: 1 }, { unique: true });
aircraftSchema.index({ organizationId: 1, serialNumber: 1 }, { unique: true });
aircraftSchema.index({ organizationId: 1, status: 1, updatedAt: -1 });

export type AircraftDocument = InferSchemaType<typeof aircraftSchema>;
export const Aircraft = (models.Aircraft as Model<AircraftDocument> | undefined) ?? model<AircraftDocument>('Aircraft', aircraftSchema);
