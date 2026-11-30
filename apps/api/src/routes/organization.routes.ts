import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermission } from '../middleware/authorize.js';
import { Membership } from '../models/membership.model.js';
import { Organization } from '../models/organization.model.js';
import { User } from '../models/user.model.js';

export const organizationRouter = Router();
organizationRouter.use(authenticate);

organizationRouter.get('/', async (request, response) => {
  const auth = request.auth;
  if (!auth) {
    response.status(401).json({ error: { code: 'AUTHENTICATION_REQUIRED', message: 'Sign in is required.' } });
    return;
  }

  const memberships = await Membership.find({ userId: auth.userId, status: 'active' })
    .populate('organizationId', 'name slug status')
    .sort({ createdAt: 1 })
    .lean();

  response.status(200).json({
    data: memberships.map((membership) => {
      const organization = membership.organizationId as unknown as { _id: unknown; name: string; slug: string; status: string };
      return {
        membershipId: String(membership._id),
        organization: { id: String(organization._id), name: organization.name, slug: organization.slug },
        role: membership.role,
        status: membership.status,
        active: String(membership.organizationId) === auth.organizationId,
      };
    }),
  });
});

organizationRouter.get('/members', requirePermission('members:read'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;

  const members = await Membership.find({ organizationId: auth.organizationId })
    .populate('userId', 'name email status')
    .sort({ createdAt: 1 })
    .lean();

  response.status(200).json({
    data: members.map((membership) => {
      const user = membership.userId as unknown as { _id: unknown; name: string; email: string; status: string };
      return {
        id: String(membership._id),
        user: { id: String(user._id), name: user.name, email: user.email, status: user.status },
        role: membership.role,
        status: membership.status,
      };
    }),
  });
});

const addMemberSchema = z.object({
  email: z.string().trim().email().max(254),
  role: z.enum(['admin', 'maintenance_manager', 'technician', 'viewer']),
});

organizationRouter.post('/members', requirePermission('members:manage'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;

  const parsed = addMemberSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'A valid email and assignable role are required.', details: parsed.error.flatten().fieldErrors } });
    return;
  }

  const user = await User.findOne({ email: parsed.data.email.toLowerCase(), status: 'active' }).select('_id name email');
  if (!user) {
    response.status(404).json({ error: { code: 'USER_NOT_FOUND', message: 'The user must create an AeroMaint account before being added to this organization.' } });
    return;
  }

  try {
    const membership = await Membership.create({
      organizationId: auth.organizationId,
      userId: user._id,
      role: parsed.data.role,
      status: 'active',
    });

    response.status(201).json({
      data: {
        id: String(membership._id),
        user: { id: String(user._id), name: user.name, email: user.email },
        role: membership.role,
        status: membership.status,
      },
    });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 11000) {
      response.status(409).json({ error: { code: 'MEMBERSHIP_EXISTS', message: 'This user is already a member of the organization.' } });
      return;
    }
    throw error;
  }
});

organizationRouter.get('/profile', requirePermission('organization:read'), async (request, response) => {
  const auth = request.auth;
  if (!auth) return;

  const organization = await Organization.findById(auth.organizationId).select('name slug status createdAt').lean();
  if (!organization) {
    response.status(404).json({ error: { code: 'ORGANIZATION_NOT_FOUND', message: 'The active organization was not found.' } });
    return;
  }

  response.status(200).json({ data: { id: String(organization._id), name: organization.name, slug: organization.slug, status: organization.status, createdAt: organization.createdAt } });
});
