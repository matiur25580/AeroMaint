# AeroMaint

**Enterprise Aircraft Maintenance & MRO Operations Platform**

AeroMaint is a TypeScript-first MERN application for aviation maintenance organizations, MRO providers, and fleet operators. The product is being built incrementally around aircraft and component records, maintenance planning, inspections, work orders, parts traceability, technician workflows, and auditable operational reporting.

> **Project status:** Milestone 1 foundation and Milestone 2 identity/organization tenancy are implemented on separate review branches. Automated CI and database-backed security validation remain required before treating these capabilities as production-ready. This project is not aviation-certified or a substitute for approved maintenance data and qualified personnel.

## Product vision

- Aircraft and component registries with traceable identities and lifecycle states.
- Scheduled and unscheduled maintenance planning, inspections, findings, and work orders.
- Parts, inventory, supplier records, and maintenance evidence references.
- Technician assignments, approvals, operational dashboards, and audit history.
- Organization-scoped access with explicit roles and permissions.

## Technology

- **Frontend:** React, TypeScript, Vite
- **Backend:** Node.js, Express 5, TypeScript
- **Data:** MongoDB, Mongoose
- **Validation:** Zod
- **Identity:** scrypt password hashing, signed short-lived JWT access tokens, hashed rotating refresh sessions
- **Quality:** ESLint, Prettier, Vitest, Supertest
- **Delivery:** Docker Compose and GitHub Actions

## Repository layout

- apps/api — Express API, identity, tenancy, authorization
- apps/web — React application
- docs — Architecture, security, roadmap
- .github/workflows — CI
- docker-compose.yml — Local services
- package.json — npm workspaces

## Getting started

### Prerequisites

- Node.js 20.19+ (or 22.12+)
- npm 10+
- Docker Desktop (optional, for MongoDB)

### Install and configure

Run npm install, then copy apps/api/.env.example to apps/api/.env.

Set MONGODB_URI, CORS_ORIGIN, and a unique ACCESS_TOKEN_SECRET in apps/api/.env. Do not commit real credentials. The example secret is for local development only.

### Run MongoDB and the application

Run docker compose up -d mongodb, then npm run dev.

- Web application: http://localhost:5173
- API: http://localhost:4000
- Health endpoint: http://localhost:4000/api/v1/health

### Quality checks

Run npm run typecheck, npm run lint, npm test, and npm run build.

## Identity and organization tenancy

- POST /api/v1/auth/register creates a user, organization, and initial owner membership.
- POST /api/v1/auth/login authenticates an existing account.
- POST /api/v1/auth/refresh rotates the HttpOnly refresh session and returns a new short-lived access token.
- POST /api/v1/auth/logout revokes the current refresh session.
- POST /api/v1/auth/switch-organization switches to another active membership and rotates the refresh session.
- GET /api/v1/auth/me returns the authenticated user, active organization, role, and permissions.
- GET /api/v1/organizations lists the caller's active organization memberships.
- GET /api/v1/organizations/profile returns the active organization profile.
- GET /api/v1/organizations/members lists members in the active organization.
- POST /api/v1/organizations/members adds an existing AeroMaint account with a non-owner role.

Roles are owner, admin, maintenance_manager, technician, and viewer. Protected API requests require a Bearer access token and re-check the active user and membership in MongoDB. Tenant-owned modules must scope every database operation to the authenticated organizationId.

The frontend keeps access tokens in memory; refresh tokens are HttpOnly cookies and are not exposed to JavaScript. MongoDB-backed integration tests exercise registration, refresh replay revocation, logout, tenant-claim mismatch, organization switching, and member-role enforcement.

## Engineering principles

1. Tenant context must be derived from the authenticated server-side identity, never trusted from a client-supplied organization ID.
2. Validate untrusted input at API boundaries and return consistent, non-sensitive errors.
3. Keep business rules in domain/service layers rather than route handlers.
4. Record auditable changes for operationally significant actions.
5. Treat aviation records as safety-relevant data: retain provenance and avoid claiming regulatory compliance without a validated compliance program.
6. Do not store uploaded files directly in the application database; use a controlled object-storage integration with authorization and evidence metadata.

## Security and roadmap

See docs/SECURITY.md, docs/ROADMAP.md, and docs/ARCHITECTURE.md. Database-backed authorization integration tests, independent security review, operational controls, and CI verification are still required before production use.

## Disclaimer

AeroMaint is a software engineering portfolio project. It is not an approved maintenance program, maintenance release system, aircraft airworthiness determination tool, or substitute for approved maintenance data and qualified personnel.
