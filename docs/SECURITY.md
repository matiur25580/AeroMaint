# Security

## Implemented controls

- Helmet security headers, configured CORS, a JSON body limit, and global API rate limiting.
- Authentication endpoints have a separate rate limit.
- Environment variables are validated at startup; production refuses the development access-token secret.
- Passwords are hashed with Node.js scrypt and verified with timing-safe comparison. Plaintext passwords are never persisted.
- Access tokens are short-lived HS256 JWTs with issuer, audience, algorithm, subject, and expiry validation.
- Refresh tokens are cryptographically random, stored only as SHA-256 hashes, rotated on use, and revocable at logout.
- Refresh cookies are HttpOnly, SameSite=Strict, scoped to the authentication API path, and Secure in production.
- Refresh/logout endpoints require the configured browser Origin.
- Protected API requests verify the access token and re-check active user and organization membership against MongoDB.
- Role-based permission checks are enforced on organization and member endpoints.
- Memberships have a unique compound index on organization and user.

## Authentication and tenancy invariants

1. Never trust an organization ID, role, or permission supplied in a request body or query string.
2. Tenant context is derived from the signed access-token claims and confirmed against an active membership record on every protected request.
3. Tenant-owned controllers must filter by request.auth.organizationId on every read and write.
4. Refresh-token values must never be logged or stored in plaintext.
5. If a previously rotated refresh token is reused, revoke all active sessions in that token family.
6. Organization switching requires an active membership and rotates the refresh session into the selected organization context.
7. Do not place access tokens in localStorage or sessionStorage. The frontend keeps the access token in memory and relies on the HttpOnly refresh cookie for session restoration.
8. Do not allow an organization administrator to grant the owner role through the member-add endpoint.

## Configuration

Set a unique random ACCESS_TOKEN_SECRET of at least 32 characters in production. Configure CORS_ORIGIN to the exact trusted frontend origin. Never deploy with the development placeholder in .env.example.

## Required before production

- Expand database-backed integration tests to cover failure injection for registration rollback and refresh-session persistence errors.
- Add CSRF defense appropriate to the final deployment topology and trusted-origin policy.
- Add request correlation IDs, structured redacted logs, and security event monitoring.
- Add dependency scanning, secret scanning, and container image scanning.
- Define backups, retention, restore tests, incident response, and key rotation.
- Integrate object storage using private buckets, short-lived signed URLs, content validation, and malware scanning where appropriate.
- Conduct independent security review and operational threat modeling.

## Aviation and customer data

Do not use real aircraft records, maintenance release data, personal information, supplier credentials, or customer documents in development fixtures. Use synthetic data only. Do not claim FAA, EASA, Part-145, or other regulatory compliance based only on application features.

## Vulnerability reporting

Please report vulnerabilities privately to the repository owner rather than publishing exploit details in an issue.

## Fleet registry tenant boundaries

- Aircraft and component queries must always include the authenticated `organizationId`; client-supplied tenant identifiers are rejected by strict request schemas.
- Aircraft tail numbers and aircraft serial numbers are unique within an organization, not globally. Component serial numbers are also tenant-unique.
- Component installation and reassignment must verify that the target aircraft belongs to the same active organization.
- Aircraft retirement is blocked while installed components remain assigned. Component retirement clears the aircraft assignment and records a removal timestamp.
- Fleet read endpoints require `fleet:read`; every write or retirement endpoint requires `fleet:write` and must never infer authorization from a client-provided role.
- Registry records are software tracking records only. They do not certify airworthiness, authorize maintenance release, or replace approved maintenance data and qualified personnel.
