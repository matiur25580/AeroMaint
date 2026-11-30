import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

const refreshSessionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    membershipId: { type: Schema.Types.ObjectId, ref: 'Membership', required: true },
    tokenHash: { type: String, required: true, unique: true, select: false },
    familyId: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    revokedAt: { type: Date, default: null },
    replacedByTokenHash: { type: String, default: null },
    userAgent: { type: String, maxlength: 500, default: null },
    ipAddress: { type: String, maxlength: 64, default: null },
  },
  { timestamps: true },
);

export type RefreshSessionDocument = InferSchemaType<typeof refreshSessionSchema>;
export const RefreshSession = (models.RefreshSession as Model<RefreshSessionDocument> | undefined) ?? model<RefreshSessionDocument>('RefreshSession', refreshSessionSchema);
