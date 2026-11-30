import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

const inspectionResponseSchema = new Schema(
  {
    questionKey: { type: String, required: true, trim: true, maxlength: 60 },
    value: { type: Schema.Types.Mixed, default: null },
    comment: { type: String, trim: true, maxlength: 1000, default: '' },
  },
  { _id: false },
);

const inspectionSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    templateId: { type: Schema.Types.ObjectId, ref: 'InspectionTemplate', required: true, index: true },
    templateRevision: { type: Number, required: true, min: 1 },
    assetType: { type: String, enum: ['aircraft', 'component'], required: true, index: true },
    assetId: { type: Schema.Types.ObjectId, required: true, index: true },
    performedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['in_progress', 'submitted'], default: 'in_progress', index: true },
    responses: { type: [inspectionResponseSchema], default: [] },
    notes: { type: String, trim: true, maxlength: 3000, default: '' },
    startedAt: { type: Date, required: true, default: Date.now },
    submittedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

inspectionSchema.index({ organizationId: 1, assetType: 1, assetId: 1, createdAt: -1 });
inspectionSchema.index({ organizationId: 1, status: 1, createdAt: -1 });

export type InspectionDocument = InferSchemaType<typeof inspectionSchema>;
export const Inspection =
  (models.Inspection as Model<InspectionDocument> | undefined) ??
  model<InspectionDocument>('Inspection', inspectionSchema);
