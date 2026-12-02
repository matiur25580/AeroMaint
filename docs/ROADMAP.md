# Product Roadmap

Milestones are intentionally incremental. A capability is complete only after implementation, automated tests, documentation, and review.

## Milestone 1 — Enterprise foundation

- [x] npm-workspaces monorepo
- [x] React + TypeScript + Vite application shell
- [x] Express + TypeScript API
- [x] MongoDB/Mongoose connection boundary
- [x] Zod environment validation
- [x] Centralized 404 and error handling
- [x] Security middleware baseline
- [x] API liveness endpoint
- [x] Docker Compose development/runtime stack
- [x] API smoke tests
- [x] GitHub Actions CI baseline
- [ ] Execute install, typecheck, lint, test, and Docker build in a real CI environment

## Milestone 2 — Identity and organization tenancy

- [x] Organization registration with initial owner membership
- [x] Password hashing using Node.js scrypt and timing-safe verification
- [x] Short-lived signed access tokens with issuer, audience, and expiry validation
- [x] Opaque refresh tokens stored only as SHA-256 hashes
- [x] Atomic refresh-token rotation, replay-family revocation, and logout revocation
- [x] HttpOnly, SameSite refresh cookie and trusted-origin checks
- [x] Active user and membership verification on every protected API request
- [x] Organization-scoped role/permission policy and member management for existing accounts
- [x] Protected profile and organization endpoints
- [x] Secure organization switching with refresh-session rotation
- [x] Frontend registration, sign-in, session restoration, and sign-out
- [x] Unit and API guard tests
- [ ] Execute dependency install, typecheck, lint, tests, and production build in CI
- [x] MongoDB-backed integration tests for registration, refresh rotation/replay, logout revocation, cross-tenant denial, organization switching, and role enforcement

## Milestone 3 — Aircraft and component registry

- [x] Tenant-scoped aircraft and component records
- [x] Unique tail-number, aircraft serial, and component serial constraints per organization
- [x] Aircraft lifecycle and operational status with safe retirement rules
- [x] Component installation assignment and status transitions
- [x] Search, filters, sorting, and bounded pagination
- [x] Permission-protected CRUD and tenant-boundary integration tests
- [x] Authenticated React fleet registry with aircraft and component workflows
- [x] API documentation and security boundaries

## Milestone 4 — Maintenance planning and work execution

- [x] Tenant-scoped maintenance program records and management permission
- [x] Calendar, hour, and cycle due-item calculation using server-derived usage baselines
- [x] Due-item snapshots with source update and calculation timestamps
- [x] Versioned inspection templates with typed response validation
- [x] Tenant-scoped inspection execution, required-answer submission, and finding lifecycle
- [x] Tenant-scoped work-order creation and asset/due-item validation
- [x] Technician assignment and task execution tracking
- [x] Independent review, approval/rejection, and close-out transitions
- [x] Work-order event history and tenant/role integration coverage
- [ ] Evidence metadata and controlled file-storage integration
- Inspection templates and findings
- Work orders, assignments, approvals, and status transitions
- Evidence metadata and controlled file-storage integration

## Milestone 5 — Parts and procurement

- [x] Organization-scoped part master and inventory locations
- [x] Supplier records and draft/submitted purchase orders
- [x] Controlled receiving with lot/serial traceability and over-receipt prevention
- [x] Stock receipt movement ledger
- [ ] Work-order reservation and stock issue workflows (future milestone)

## Milestone 6 — Audit, reporting, and operational intelligence

- [x] Append-only stock movement and inventory audit events
- [x] Operational inventory dashboard with low-stock, expiry, and purchase-order status summaries
- [x] Paginated stock movement and audit history
- [ ] Notifications and escalation rules
- [ ] Performance, observability, backup, and security hardening

## Explicit non-goals for the initial milestones

No AI predictions, aircraft telemetry integrations, supplier scraping, aviation regulatory certification, electronic maintenance release, or production-readiness claims will be represented as implemented without dedicated engineering, validation, and domain review.
