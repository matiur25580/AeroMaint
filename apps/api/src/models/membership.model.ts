import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';
import { ROLES } from '../authorization/permissions.js';

const membershipSchema = new Schema(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    role: { type: String, enum: [...ROLES], required: true },
    status: { type: String, enum: ['active', 'suspended'], default: 'active', index: true },
  },
  { timestamps: true },
);

membershipSchema.index({ organizationId: 1, userId: 1 }, { unique: true });

export type MembershipDocument = InferSchemaType<typeof membershipSchema>;
export const Membership = (models.Membership as Model<MembershipDocument> | undefined) ?? model<MembershipDocument>('Membership', membershipSchema);
