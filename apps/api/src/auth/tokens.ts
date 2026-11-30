import { randomBytes, createHash } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { env } from '../config/env.js';

const ACCESS_TOKEN_ISSUER = 'aeromaint-api';
const ACCESS_TOKEN_AUDIENCE = 'aeromaint-web';
const signingKey = new TextEncoder().encode(env.ACCESS_TOKEN_SECRET);

export interface AccessTokenClaims {
  userId: string;
  organizationId: string;
  membershipId: string;
}

export function createRefreshToken(): string {
  return randomBytes(48).toString('base64url');
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function signAccessToken(claims: AccessTokenClaims): Promise<string> {
  return new SignJWT({
    organizationId: claims.organizationId,
    membershipId: claims.membershipId,
    tokenType: 'access',
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(claims.userId)
    .setIssuer(ACCESS_TOKEN_ISSUER)
    .setAudience(ACCESS_TOKEN_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + env.ACCESS_TOKEN_TTL_SECONDS)
    .sign(signingKey);
}

export async function verifyAccessToken(token: string): Promise<AccessTokenClaims> {
  const { payload } = await jwtVerify(token, signingKey, {
    algorithms: ['HS256'],
    issuer: ACCESS_TOKEN_ISSUER,
    audience: ACCESS_TOKEN_AUDIENCE,
  });

  if (
    typeof payload.sub !== 'string' ||
    typeof payload.organizationId !== 'string' ||
    typeof payload.membershipId !== 'string' ||
    payload.tokenType !== 'access'
  ) {
    throw new Error('Invalid access token claims');
  }

  return {
    userId: payload.sub,
    organizationId: payload.organizationId,
    membershipId: payload.membershipId,
  };
}
