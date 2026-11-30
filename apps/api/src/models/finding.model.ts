import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

const findingSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    inspectionId: { type: Schema.Types.ObjectId, ref: 'Inspection', required: true, index: true },
    assetType: { type: String, enum: ['aircraft', 'component'], required: true },
    assetId: { type: Schema.Types.ObjectId, required: true, index: true },
    reference: { type: String, trim: true, maxlength: 60, default: '' },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, required: true, trim: true, maxlength: 3000 },
    severity: { type: String, enum: ['low', 'medium', 'high', 'critical'], required: true, index: true },
    status: { type: String, enum: ['open', 'in_progress', 'resolved', 'deferred'], default: 'open', index: true },
    correctiveAction: { type: String, trim: true, maxlength: 2000, default: '' },
    reportedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

findingSchema.index({ organizationId: 1, status: 1, severity: 1, createdAt: -1 });

export type FindingDocument = InferSchemaType<typeof findingSchema>;
export const Finding =
  (models.Finding as Model<FindingDocument> | undefined) ??
  model<FindingDocument>('Finding', findingSchema);
