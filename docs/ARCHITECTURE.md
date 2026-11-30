# Architecture

## Current foundation

AeroMaint is an npm-workspaces monorepo with two separately deployable applications:

- `apps/web`: React + TypeScript + Vite presentation layer.
- `apps/api`: Express + TypeScript HTTP API.
- MongoDB is accessed through Mongoose from the API only.

The browser must never connect directly to MongoDB. The API owns authentication, authorization, validation, business rules, persistence, and audit boundaries.

## Request flow

```text
Browser
  |
  | HTTPS / JSON
  v
React application
  |
  | /api/v1/*
  v
Express middleware
  |-- security headers
  |-- CORS policy
  |-- JSON size limit
  |-- rate limiting
  v
Versioned route
  |
  v
Application service (introduced with domain milestones)
  |
  v
Mongoose model
  |
  v
MongoDB
```

## Planned domain boundaries

- Identity and organizations
- Aircraft and component registry
- Maintenance programs and planning
- Inspections, findings, and evidence metadata
- Work orders and technician assignments
- Parts, inventory, suppliers, and procurement
- Audit events and operational reporting

Domain modules should not import each other's persistence internals. Cross-domain workflows should be expressed through application services and explicit contracts.

## Tenant isolation

Every tenant-owned record will carry a server-controlled `organizationId`. After authentication, middleware resolves the active organization from verified membership. Repository queries must include that organization scope. Client-provided organization identifiers are never authorization evidence.

Tests must cover cross-tenant read, update, delete, and list attempts before tenant-owned modules are considered complete.

## API conventions

- Prefix: `/api/v1`
- Success envelope: `{ data }`; error envelope: `{ error }`.
- Validate request parameters, query strings, and bodies at route boundaries.
- Use pagination for collection endpoints.
- Avoid returning secrets, internal stack traces, or raw database errors.

## Operational boundaries

The current health route is a liveness check only. A future readiness endpoint should report dependency health separately. Aviation maintenance data requires qualified domain review, controlled procedures, provenance, and an appropriate regulatory compliance program; this software foundation does not provide those approvals.

## Fleet registry domain

The API mounts the fleet router at `/api/v1/fleet`. `Aircraft` and `Component` are separate tenant-owned MongoDB collections. Both store `organizationId` and have tenant-scoped compound indexes; aircraft tail number and aircraft serial number are unique within an organization, as is component serial number. Route handlers derive tenant identity from `request.auth`, validate payloads with strict Zod schemas, and apply `fleet:read` / `fleet:write` authorization. Component installation and reassignment validate the target aircraft within the same organization. Retire operations are soft lifecycle transitions rather than physical deletion.
