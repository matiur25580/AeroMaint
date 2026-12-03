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

## Milestone 5 — Parts and procurement

- [x] Organization-scoped part master and inventory locations
- [x] Supplier records and draft/submitted purchase orders
- [x] Controlled receiving with lot/serial traceability and over-receipt prevention
- [x] Stock receipt movement ledger

## Milestone 6 — Audit, reporting, and operational intelligence

- [x] Append-only stock movement and inventory audit events
- [x] Operational inventory dashboard with low-stock, expiry, and purchase-order status summaries
- [x] Paginated stock movement and audit history
- [ ] Notifications and escalation rules
- [ ] Performance, observability, backup, and security hardening

## Milestone 7 — Work-order material control

- [x] Reserve serviceable, non-expired inventory lots against tenant-scoped work orders
- [x] Issue reserved stock to assigned/in-progress work orders with immutable stock movement references
- [x] Release unused reservations and block close/cancel while reservations remain active
- [x] Role-scoped React work-order workspace

## Milestone 8 — Maintenance history and repeat-work intelligence

- [x] Immutable maintenance snapshots generated on independently approved work-order close-out
- [x] Complete linked maintenance due items on close-out
- [x] Tenant-scoped, paginated asset maintenance history
- [x] Descriptive 90-day repeat-work summary and maintenance-history workspace
- [ ] Transactional reconciliation, notification/escalation, predictive reliability, telemetry and approved aviation release integrations remain future work

## Milestone 9 — Maintenance alerts and deterministic escalation

- [x] Tenant-scoped, deduplicated in-app alerts generated from current maintenance due-item calculations
- [x] Deterministic warning/high/critical severity, including critical escalation at seven calendar days overdue
- [x] Management-only, bounded, paginated evaluation and alert inbox APIs
- [x] Management acknowledgement and automatic resolution when the linked due item is completed or no longer due
- [x] Manager-only React alert workspace and API integration tests for idempotency, acknowledgement, resolution, role denial and tenant isolation
- [ ] Scheduled/background evaluation and external email, SMS or push delivery remain future work

## Milestone 10 — Inspection finding disposition governance

- [x] Tenant-scoped disposition proposals linked to unresolved inspection findings and source asset provenance
- [x] Corrective-action plans and time-bounded deferral rationale with safe evidence references
- [x] Independent maintenance-manager review, reasoned decisions, append-only actor events and conditional transitions
- [x] Bounded register API, automated invariant tests and documentation
- [ ] Automatic work-order creation, external evidence upload, maintenance release and airworthiness decisions remain out of scope

## Milestone 11 — Maintenance evidence register and provenance

- [x] Tenant-scoped evidence metadata linked to immutable, independently closed maintenance records
- [x] Server-derived work-order and aircraft/component provenance; client-supplied tenant and asset identifiers are never trusted
- [x] Safe vault://, s3:// and gs:// references, media metadata, byte-size bounds and optional SHA-256 digest validation
- [x] Bounded register API with category, status, asset and source-record filters
- [x] Append-only registration/withdrawal events, manager-only withdrawal and registrant/reviewer separation
- [x] Automated metadata invariant tests and operational boundary documentation
- [ ] Binary upload/download, malware scanning, storage retention enforcement, maintenance release and airworthiness decisions remain out of scope


## Milestone 12 — Independent maintenance evidence review

- [x] Pending/accepted/rejected evidence review state with reviewer, timestamp and reason
- [x] Manager-only one-time review decision with registrant/reviewer separation
- [x] Tenant-scoped atomic transition to prevent duplicate concurrent reviews
- [x] Review queue filter and supporting index
- [x] Automated review-policy tests and security-boundary documentation
- [ ] File-content verification, malware scanning, storage retention enforcement, maintenance release and airworthiness decisions remain out of scope

## Milestone 13 — Internal maintenance release-to-service verification

- [x] Tenant-scoped internal release review linked to immutable closed maintenance records and work orders
- [x] Snapshot task completion, accepted evidence provenance and work-order material traceability
- [x] Deterministic blockers for incomplete tasks, unaccepted/withdrawn evidence and active material reservations
- [x] Assigned active manager-level certifier with separation from proposer and source work-order reviewer/closer
- [x] Reasoned accepted/rejected/rework decisions, append-only events and optimistic concurrency
- [x] Bounded review API, React workspace, policy tests and scope documentation
- [ ] MongoDB-backed adversarial tenant, concurrent decision and browser workflow tests remain required

## Explicit non-goals

No AI predictions, aircraft telemetry integrations, supplier scraping, aviation regulatory certification, electronic maintenance release, or production-readiness claims will be represented as implemented without dedicated engineering, validation, and domain review.
