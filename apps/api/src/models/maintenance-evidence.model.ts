import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';
const eventSchema = new Schema({ type: { type: String, enum: ['registered','reviewed','withdrawn'], required: true }, note: { type: String, trim: true, maxlength: 1000, required: true }, actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true }, decision: { type: String, enum: ['accepted','rejected'], default: null }, at: { type: Date, required: true, default: Date.now } }, { _id: false });
const schema = new Schema({
 organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, immutable: true },
 maintenanceRecordId: { type: Schema.Types.ObjectId, ref: 'MaintenanceRecord', required: true, immutable: true },
 workOrderId: { type: Schema.Types.ObjectId, ref: 'WorkOrder', required: true, immutable: true },
 assetType: { type: String, enum: ['aircraft','component'], required: true, immutable: true },
 assetId: { type: Schema.Types.ObjectId, required: true, immutable: true },
 category: { type: String, enum: ['task_completion','inspection','part_traceability','calibration','damage','other'], required: true, immutable: true },
 label: { type: String, trim: true, maxlength: 160, required: true, immutable: true },
 description: { type: String, trim: true, maxlength: 1000, default: '', immutable: true },
 reference: { type: String, trim: true, maxlength: 500, required: true, immutable: true },
 mediaType: { type: String, trim: true, maxlength: 120, default: 'application/octet-stream', immutable: true },
 byteSize: { type: Number, min: 0, max: 1073741824, required: true, immutable: true },
 sha256: { type: String, match: /^[a-f0-9]{64}$/i, default: null, immutable: true },
 capturedAt: { type: Date, required: true, immutable: true },
 registeredBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
 status: { type: String, enum: ['active','withdrawn'], default: 'active' },
 withdrawnBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
 withdrawnAt: { type: Date, default: null },
 withdrawalNote: { type: String, trim: true, maxlength: 1000, default: '' },
 reviewStatus: { type: String, enum: ['pending','accepted','rejected'], default: 'pending' },
 reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
 reviewedAt: { type: Date, default: null },
 reviewNote: { type: String, trim: true, maxlength: 1000, default: '' },
 events: { type: [eventSchema], default: [] },
}, { timestamps: true, versionKey: false });
schema.index({ organizationId: 1, maintenanceRecordId: 1, createdAt: -1 });
schema.index({ organizationId: 1, assetType: 1, assetId: 1, category: 1, createdAt: -1 });
schema.index({ organizationId: 1, status: 1, createdAt: -1 });
schema.index({ organizationId: 1, reviewStatus: 1, createdAt: -1 });
export type MaintenanceEvidenceDocument = InferSchemaType<typeof schema>;
export const MaintenanceEvidence = (models.MaintenanceEvidence as Model<MaintenanceEvidenceDocument> | undefined) ?? model<MaintenanceEvidenceDocument>('MaintenanceEvidence', schema);
