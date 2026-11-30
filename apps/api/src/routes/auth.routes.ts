import { randomBytes } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { hashPassword, verifyPassword } from '../auth/password.js';
import { createRefreshToken, hashRefreshToken, signAccessToken } from '../auth/tokens.js';
import { authenticate } from '../middleware/authenticate.js';
import { Membership } from '../models/membership.model.js';
import { Organization } from '../models/organization.model.js';
import { RefreshSession } from '../models/refresh-session.model.js';
import { User } from '../models/user.model.js';

export const authRouter = Router();
const REFRESH_COOKIE = 'aeromaint_refresh';

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254),
  password: z.string().min(12).max(128),
  organizationName: z.string().trim().min(2).max(120),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
});

const cookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path: '/api/v1/auth',
  maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
};

function clearRefreshCookie(response: Response): void {
  response.clearCookie(REFRESH_COOKIE, { httpOnly: true, secure: env.NODE_ENV === 'production', sameSite: 'strict', path: '/api/v1/auth' });
}

function hasTrustedOrigin(request: Request): boolean {
  return request.header('origin') === env.CORS_ORIGIN;
}

function refreshExpiry(): Date {
  return new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
}

async function createSessionResponse(
  response: Response,
  user: { _id: unknown; name: string; email: string },
  membership: { _id: unknown; organizationId: unknown; role: string },
  familyId = randomBytes(18).toString('hex'),
  request?: Request,
): Promise<string> {
  const refreshToken = createRefreshToken();
  const tokenHash = hashRefreshToken(refreshToken);
  const accessToken = await signAccessToken({
    userId: String(user._id),
    organizationId: String(membership.organizationId),
    membershipId: String(membership._id),
  });

  await RefreshSession.create({
    userId: user._id,
    organizationId: membership.organizationId,
    membershipId: membership._id,
    tokenHash,
    familyId,
    expiresAt: refreshExpiry(),
    userAgent: request?.header('user-agent')?.slice(0, 500) ?? null,
    ipAddress: request?.ip ?? null,
  });

  response.cookie(REFRESH_COOKIE, refreshToken, cookieOptions);
  response.status(200).json({
    data: {
      accessToken,
      tokenType: 'Bearer',
      expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
      user: { id: String(user._id), name: user.name, email: user.email },
      organization: { id: String(membership.organizationId) },
      role: membership.role,
    },
  });
  return tokenHash;
}

authRouter.post('/register', async (request, response) => {
  const parsed = registerSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Registration details are invalid.', details: parsed.error.flatten().fieldErrors } });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  if (await User.exists({ email })) {
    response.status(409).json({ error: { code: 'EMAIL_ALREADY_REGISTERED', message: 'An account with this email already exists.' } });
    return;
  }

  let createdUser: InstanceType<typeof User> | undefined;
  let createdOrganization: InstanceType<typeof Organization> | undefined;
  let createdMembership: InstanceType<typeof Membership> | undefined;
  try {
    createdUser = await User.create({
      name: parsed.data.name,
      email,
      passwordHash: await hashPassword(parsed.data.password),
    });

    const slugBase = parsed.data.organizationName
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'organization';

    createdOrganization = await Organization.create({
      name: parsed.data.organizationName,
      slug: slugBase + '-' + randomBytes(3).toString('hex'),
    });

    createdMembership = await Membership.create({
      organizationId: createdOrganization._id,
      userId: createdUser._id,
      role: 'owner',
      status: 'active',
    });

    await createSessionResponse(response, createdUser, createdMembership, undefined, request);
  } catch (error) {
    if (createdUser) await RefreshSession.deleteMany({ userId: createdUser._id });
    if (createdMembership) await Membership.deleteOne({ _id: createdMembership._id });
    if (createdOrganization) await Organization.deleteOne({ _id: createdOrganization._id });
    if (createdUser) await User.deleteOne({ _id: createdUser._id });
    if (error && typeof error === 'object' && 'code' in error && error.code === 11000) {
      response.status(409).json({ error: { code: 'REGISTRATION_CONFLICT', message: 'An account or organization with these details already exists.' } });
      return;
    }
    throw error;
  }
});

authRouter.post('/login', async (request, response) => {
  const parsed = loginSchema.safeParse(request.body);
  if (!parsed.success) {
    response.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Email or password is invalid.' } });
    return;
  }

  const user = await User.findOne({ email: parsed.data.email.toLowerCase(), status: 'active' }).select('+passwordHash');
  if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
    response.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' } });
    return;
  }

  const membership = await Membership.findOne({ userId: user._id, status: 'active' }).sort({ createdAt: 1 });
  if (!membership) {
    response.status(403).json({ error: { code: 'NO_ACTIVE_MEMBERSHIP', message: 'This account has no active organization membership.' } });
    return;
  }

  const organization = await Organization.findOne({ _id: membership.organizationId, status: 'active' });
  if (!organization) {
    response.status(403).json({ error: { code: 'ORGANIZATION_INACTIVE', message: 'The organization is not active.' } });
    return;
  }

  await createSessionResponse(response, user, membership, undefined, request);
});

authRouter.post('/refresh', async (request, response) => {
  if (!hasTrustedOrigin(request)) {
    response.status(403).json({ error: { code: 'UNTRUSTED_ORIGIN', message: 'The request origin is not allowed.' } });
    return;
  }

  const token = request.cookies?.[REFRESH_COOKIE] as string | undefined;
  if (!token) {
    response.status(401).json({ error: { code: 'REFRESH_TOKEN_MISSING', message: 'A refresh session is required.' } });
    return;
  }

  const tokenHash = hashRefreshToken(token);
  const now = new Date();
  const previous = await RefreshSession.findOneAndUpdate(
    { tokenHash, revokedAt: null, expiresAt: { $gt: now } },
    { $set: { revokedAt: now } },
    { new: true },
  );

  if (!previous) {
    const replayed = await RefreshSession.findOne({ tokenHash }).select('+tokenHash');
    if (replayed?.revokedAt) {
      await RefreshSession.updateMany(
        { familyId: replayed.familyId, revokedAt: null },
        { $set: { revokedAt: now } },
      );
    }
    clearRefreshCookie(response);
    response.status(401).json({ error: { code: 'REFRESH_SESSION_INVALID', message: 'The refresh session is expired or no longer active. Please sign in again.' } });
    return;
  }

  const [user, membership, organization] = await Promise.all([
    User.findOne({ _id: previous.userId, status: 'active' }),
    Membership.findOne({
      _id: previous.membershipId,
      userId: previous.userId,
      organizationId: previous.organizationId,
      status: 'active',
    }),
    Organization.findOne({ _id: previous.organizationId, status: 'active' }),
  ]);

  if (!user || !membership || !organization) {
    clearRefreshCookie(response);
    response.status(401).json({ error: { code: 'SESSION_NOT_ACTIVE', message: 'The account or organization membership is no longer active.' } });
    return;
  }

  const replacementHash = await createSessionResponse(response, user, membership, previous.familyId, request);
  await RefreshSession.updateOne({ _id: previous._id }, { $set: { replacedByTokenHash: replacementHash } });
});

authRouter.post('/logout', async (request, response) => {
  if (!hasTrustedOrigin(request)) {
    response.status(403).json({ error: { code: 'UNTRUSTED_ORIGIN', message: 'The request origin is not allowed.' } });
    return;
  }

  const token = request.cookies?.[REFRESH_COOKIE] as string | undefined;
  if (token) {
    await RefreshSession.updateOne(
      { tokenHash: hashRefreshToken(token), revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
  }

  clearRefreshCookie(response);
  response.status(200).json({ data: { loggedOut: true } });
});


const switchOrganizationSchema = z.object({
  organizationId: z.string().regex(/^[a-f\d]{24}$/i),
});

authRouter.post('/switch-organization', authenticate, async (request, response) => {
  if (!hasTrustedOrigin(request)) {
    response.status(403).json({ error: { code: 'UNTRUSTED_ORIGIN', message: 'The request origin is not allowed.' } });
    return;
  }

  const auth = request.auth;
  const token = request.cookies?.[REFRESH_COOKIE] as string | undefined;
  const parsed = switchOrganizationSchema.safeParse(request.body);
  if (!auth || !token || !parsed.success) {
    response.status(400).json({ error: { code: 'INVALID_ORGANIZATION_SWITCH', message: 'An active session and valid organization ID are required.' } });
    return;
  }

  const [user, membership, organization] = await Promise.all([
    User.findOne({ _id: auth.userId, status: 'active' }),
    Membership.findOne({ userId: auth.userId, organizationId: parsed.data.organizationId, status: 'active' }),
    Organization.findOne({ _id: parsed.data.organizationId, status: 'active' }),
  ]);

  if (!user || !membership || !organization) {
    response.status(403).json({ error: { code: 'ORGANIZATION_ACCESS_DENIED', message: 'You do not have an active membership in that organization.' } });
    return;
  }

  const previous = await RefreshSession.findOneAndUpdate(
    {
      tokenHash: hashRefreshToken(token),
      userId: auth.userId,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    },
    { $set: { revokedAt: new Date() } },
    { new: true },
  );

  if (!previous) {
    clearRefreshCookie(response);
    response.status(401).json({ error: { code: 'REFRESH_SESSION_INVALID', message: 'The refresh session is no longer active. Please sign in again.' } });
    return;
  }

  const replacementHash = await createSessionResponse(response, user, membership, previous.familyId, request);
  await RefreshSession.updateOne({ _id: previous._id }, { $set: { replacedByTokenHash: replacementHash } });
});

authRouter.get('/me', authenticate, async (request, response) => {
  const auth = request.auth;
  if (!auth) {
    response.status(401).json({ error: { code: 'AUTHENTICATION_REQUIRED', message: 'Sign in is required.' } });
    return;
  }

  const [user, organization, membership] = await Promise.all([
    User.findById(auth.userId).select('name email'),
    Organization.findById(auth.organizationId).select('name slug'),
    Membership.findById(auth.membershipId).select('role'),
  ]);

  if (!user || !organization || !membership) {
    response.status(401).json({ error: { code: 'SESSION_NOT_ACTIVE', message: 'The active session is no longer valid.' } });
    return;
  }

  response.status(200).json({
    data: {
      user: { id: String(user._id), name: user.name, email: user.email },
      organization: { id: String(organization._id), name: organization.name, slug: organization.slug },
      role: membership.role,
      permissions: auth.permissions,
    },
  });
});
