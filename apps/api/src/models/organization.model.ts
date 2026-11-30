import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

const organizationSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    slug: { type: String, required: true, lowercase: true, unique: true, index: true },
    status: { type: String, enum: ['active', 'suspended'], default: 'active', index: true },
  },
  { timestamps: true },
);

export type OrganizationDocument = InferSchemaType<typeof organizationSchema>;
export const Organization = (models.Organization as Model<OrganizationDocument> | undefined) ?? model<OrganizationDocument>('Organization', organizationSchema);
