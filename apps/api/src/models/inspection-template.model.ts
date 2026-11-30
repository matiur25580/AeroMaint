import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

const inspectionQuestionSchema = new Schema(
  {
    key: { type: String, required: true, trim: true, maxlength: 60 },
    label: { type: String, required: true, trim: true, maxlength: 240 },
    responseType: { type: String, enum: ['pass_fail', 'number', 'text'], required: true },
    required: { type: Boolean, default: true },
    guidance: { type: String, trim: true, maxlength: 1000, default: '' },
    minValue: { type: Number, default: null },
    maxValue: { type: Number, default: null },
  },
  { _id: false },
);

const inspectionTemplateSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    code: { type: String, required: true, trim: true, uppercase: true, maxlength: 40 },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 2000, default: '' },
    assetType: { type: String, enum: ['aircraft', 'component'], required: true, index: true },
    revision: { type: Number, min: 1, default: 1 },
    status: { type: String, enum: ['draft', 'active', 'retired'], default: 'draft', index: true },
    questions: { type: [inspectionQuestionSchema], required: true, validate: (items: unknown[]) => items.length > 0 && items.length <= 100 },
  },
  { timestamps: true },
);

inspectionTemplateSchema.index({ organizationId: 1, code: 1, revision: 1 }, { unique: true });
inspectionTemplateSchema.index({ organizationId: 1, assetType: 1, status: 1, updatedAt: -1 });

export type InspectionTemplateDocument = InferSchemaType<typeof inspectionTemplateSchema>;
export const InspectionTemplate =
  (models.InspectionTemplate as Model<InspectionTemplateDocument> | undefined) ??
  model<InspectionTemplateDocument>('InspectionTemplate', inspectionTemplateSchema);
