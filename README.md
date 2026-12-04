# AeroMaint

**Enterprise Aircraft Maintenance & MRO Operations Platform**

AeroMaint is a TypeScript-first MERN application for aviation maintenance organizations, MRO providers, and fleet operators. The product is being built incrementally around aircraft and component records, maintenance planning, inspections, work orders, parts traceability, technician workflows, and auditable operational reporting.

> **Project status:** Milestones 1–13 have implementation increments on `main`, covering enterprise identity and tenancy, fleet registry, maintenance planning and execution, inventory traceability, maintenance history and alerts, inspection-finding governance, evidence provenance and independent evidence review, and an internal maintenance release-readiness review. The M13 workflow still requires database-backed adversarial tenant/concurrency tests and browser workflow validation. Independent security/domain validation and production operational hardening remain necessary. AeroMaint is not aviation-certified and is not a substitute for approved maintenance data or qualified personnel.

## Product vision

- Aircraft and component registries with traceable identities and lifecycle states.
- Scheduled and unscheduled maintenance planning, inspections, findings, and work orders.
- Parts, inventory, supplier records, and maintenance evidence references.
- Technician assignments, approvals, operational dashboards, and audit history.
- Organization-scoped access with explicit roles and permissions.

## Research collaboration: AssetOpsBench / AAAI-27 Bridge B2

AeroMaint has a proposed practitioner use case focused on evidence-grounded maintenance work-order drafting with human review gates. This is a research proposal only: no AI agent, live telemetry integration, benchmark adapter, or operational aviation deployment is currently claimed. See [the use-case proposal](docs/assetopsbench-bridge-b2.md) for the workflow, failure taxonomy, candidate evaluation measures, reproducibility plan, and safety boundaries.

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

## Aircraft and component registry

The Milestone 3 registry is available under `/api/v1/fleet` and is always scoped to the authenticated organization. The API supports aircraft create/read/update/retire, component registration against an aircraft, component listing/update/retirement, search, status filters, stable sorting, and bounded pagination.

- `GET /api/v1/fleet/aircraft` — paginated aircraft search and status filtering.
- `POST /api/v1/fleet/aircraft` — register an aircraft using a tenant-unique tail number and serial number.
- `GET /api/v1/fleet/aircraft/:aircraftId` — retrieve an aircraft in the active organization.
- `PATCH /api/v1/fleet/aircraft/:aircraftId` — update validated aircraft attributes and lifecycle status.
- `DELETE /api/v1/fleet/aircraft/:aircraftId` — retire an aircraft; retirement is blocked while installed components remain.
- `GET /api/v1/fleet/aircraft/:aircraftId/components` — list components installed on an aircraft.
- `POST /api/v1/fleet/aircraft/:aircraftId/components` — register a component against an aircraft in the active organization.
- `GET /api/v1/fleet/components` — paginated component search and filtering.
- `PATCH /api/v1/fleet/components/:componentId` — update a component and its assignment/status.
- `DELETE /api/v1/fleet/components/:componentId` — retire a component and clear its aircraft assignment.

Aircraft statuses are `active`, `maintenance`, `grounded`, and `retired`. Component statuses are `serviceable`, `installed`, `unserviceable`, `repair`, and `retired`. Tail numbers, aircraft serial numbers, and component serial numbers are unique within an organization. The frontend exposes the registry to authenticated members and only shows write controls when the server-issued permissions include `fleet:write`.

## Maintenance planning API — Milestone 4 foundation

The first Milestone 4 backend slice adds tenant-scoped maintenance programs and due-item calculations under `/api/v1/maintenance`.

- `GET /api/v1/maintenance/programs` and `GET /api/v1/maintenance/programs/:programId` — read active-organization programs.
- `POST /api/v1/maintenance/programs` and `PATCH /api/v1/maintenance/programs/:programId` — management-only program administration.
- `POST /api/v1/maintenance/programs/:programId/due-items` — create a schedule for an applicable aircraft or component.
- `GET /api/v1/maintenance/due-items` — list calculated due status using the latest registered aircraft/component usage counters.

Program intervals can be calendar days, airframe/component hours, and/or cycles. Usage baselines are taken from the server-side asset record when a due item is created; a client cannot supply or alter an organization ID or usage baseline. Each calculation returns the source record's update timestamp and a calculation timestamp. Because no flight/telemetry ingestion exists yet, usage-based due status is only as current as the registry counters and must not be presented as live telemetry. Program administration requires the dedicated `maintenance:planning:manage` permission, assigned only to owners, admins, and maintenance managers.

This is the planning and inspection API foundation. Versioned inspection templates support pass/fail, numeric, and text questions; inspectors can save responses, submit completed inspections, and raise findings linked to the inspected asset. Finding status and corrective-action notes are tracked. The work-order API supports draft creation, release, tenant-scoped technician assignment, task execution, review submission, independent approval/rejection, and close-out. Work-order events retain the operational transition history. Evidence storage and a frontend maintenance workspace remain subsequent Milestone 4 work.

## Inspection finding disposition governance — Milestone 10

Unresolved inspection findings can receive a proposed corrective-action plan or a time-bounded deferral rationale. A maintenance manager independently approves, rejects, or requests revision. The workflow retains actor-attributed disposition events and secure evidence references; it does not create work orders, authorize maintenance release, or determine airworthiness. See `docs/m10-inspection-finding-disposition-governance.md`.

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

### Work order API

- `POST /api/v1/work-orders` — create a draft work order for an aircraft or component in the active organization.
- `GET /api/v1/work-orders` and `GET /api/v1/work-orders/:workOrderId` — list and retrieve work orders; technicians see only work assigned to them.
- `POST /:workOrderId/open` and `POST /:workOrderId/assign` — release and assign to an active organization technician.
- `POST /:workOrderId/start`, `PATCH /:workOrderId/tasks/:taskId`, and `POST /:workOrderId/submit-review` — technician execution workflow.
- `POST /:workOrderId/review` and `POST /:workOrderId/close` — independent manager review and close-out.
- `POST /:workOrderId/cancel` — cancel a draft, open, or assigned work order.

Transitions are explicit; client-supplied organization IDs and assignee roles are not trusted. The creator and assigned technician cannot review or close their own work. Task completion and status changes append server-authored work-order events. Material reservations, issue and release are recorded against the work order; actual installation/fitment and regulatory release remain out of scope.

## Parts, procurement & inventory — Milestone 5

- Organization-scoped part master, supplier and inventory location registers.
- Draft purchase orders with validated supplier and part references, explicit submission, and controlled receiving.
- Receiving creates traceable lots/serial records and stock receipt ledger entries; over-receiving is rejected.
- Serialized parts require one serial number per receipt and serial numbers are unique within an organization.
- APIs are under `/api/v1/inventory`: `/parts`, `/suppliers`, `/locations`, `/purchase-orders`, `/purchase-orders/:id/submit`, `/purchase-orders/:id/receive`, and `/lots`.

See [Milestone 5 documentation](docs/milestone-5-parts-procurement.md).

## Inventory audit & operational intelligence — Milestone 6

- Append-only stock movement and inventory audit ledgers record receiving and master-data/procurement lifecycle changes.
- Paginated movement and audit history.
- Inventory summary includes available/on-hand/reserved totals, low-stock thresholds, expiring and expired lots, and purchase-order status counts.
- React inventory workspace provides part/supplier/location creation, purchase-order receiving, lot visibility and audit reporting.

APIs: `GET /api/v1/inventory/reports/summary`, `GET /api/v1/inventory/movements`, and `GET /api/v1/inventory/audit`.

See [Milestone 6 documentation](docs/milestone-6-inventory-audit-intelligence.md).

**Milestone 6 scope boundary:** That milestone did not yet expose work-order material reservation/issue; Milestone 7 adds that workflow. Stock transfer/adjustment, cycle-count reconciliation, supplier accreditation, certificate authenticity verification, airworthiness release, file upload or aviation compliance certification remain unimplemented. Supplier/certificate references are metadata only.


## Work-order material control — Milestone 7

- Reserve active, serviceable, non-expired inventory lots against open or assigned work orders.
- Issue reserved parts to assigned/in-progress work orders using conditional stock balance updates and append-only stock movement records.
- Release unused reservations; work orders cannot be cancelled or closed while reservations remain active.
- Technician execution and manager material-control actions are role-scoped in the React work-order workspace.

APIs: `GET/POST /api/v1/work-orders/:workOrderId/material-reservations`, `POST /api/v1/work-orders/:workOrderId/material-reservations/:reservationId/issue`, and `POST /api/v1/work-orders/:workOrderId/material-reservations/:reservationId/release`.

## Maintenance history & repeat-work intelligence — Milestone 8

- Independently approved work-order close-out creates one immutable maintenance snapshot of asset identity, completed tasks, actual hours, reviewer, closer and recorded usage counters.
- Linked maintenance due items are completed on work-order close-out.
- Paginated, tenant-scoped maintenance history and a descriptive 90-day repeat-work summary are available in the React workspace.

APIs: `GET /api/v1/maintenance/history` and `GET /api/v1/maintenance/reliability/summary`.

See [Milestones 7–8 documentation](docs/milestones-7-8-work-order-materials-maintenance-history.md). Repeat-work metrics are descriptive only, not predictive reliability or airworthiness decisions. No component installation confirmation, return-to-stock, transaction reconciliation, telemetry, predictive model or approved maintenance release is implemented.


## Maintenance alerts & escalation — Milestone 9

A management-only in-app alert queue is available under `/api/v1/maintenance/alerts`. Authorized maintenance managers can evaluate a bounded page of tenant-scoped due items, review deduplicated alerts, and acknowledge them. Evaluation recalculates due status from the current tenant-owned aircraft/component counters and the source maintenance program. Alerts are keyed uniquely by organization and due item, so repeated evaluation refreshes an existing alert rather than creating duplicates. Completed or no-longer-due items resolve their active alert; an item that becomes due again reopens its alert.

Escalation is deterministic: due-soon items are warnings, overdue items are high severity, and items at least seven calendar days overdue are critical. The React management workspace displays active and resolved alerts and supports evaluation and acknowledgement. Only roles with `maintenance:planning:manage` can evaluate, list or acknowledge the queue.

- `POST /api/v1/maintenance/alerts/evaluate` — evaluate a bounded page (`page`, `limit` up to 250) of due items.
- `GET /api/v1/maintenance/alerts?page=1&limit=25&status=open&severity=critical` — paginated alert inbox.
- `POST /api/v1/maintenance/alerts/:alertId/acknowledge` — acknowledge an active alert.

Evaluation is explicitly on-demand; no scheduler, external message delivery, predictive reliability, aircraft telemetry or maintenance-release decision is implemented. A critical alert is an operational review signal, not an airworthiness determination.

---

## Product brief & intended users

**Primary users:** MRO operations leaders, maintenance planners, licensed engineers, technicians, inventory controllers, quality reviewers and aviation auditors.

**Core value:** Bring fleet identity, maintenance execution, material traceability and review accountability into one tenant-scoped operational workspace. The system is designed around traceable records and explicit human approval rather than opaque automation.

## Enterprise capability map

| Capability area | Operational value |
|---|---|
| Fleet & component registry | Consistent asset identity, lifecycle visibility and tenant-safe lookup |
| Maintenance planning | Calendar/hour/cycle due-item visibility with source and calculation timestamps |
| Work-order execution | Assigned work, task completion, material control and independent review |
| Parts & procurement | Lot-aware stock, reservations, issue/release and movement history |
| Maintenance intelligence | Immutable close-out snapshots and descriptive repeat-work summaries |
| Governance | Role-based access, organization isolation and actor-attributed audit history |

## Architecture & engineering approach

The application follows a TypeScript MERN workspace architecture: React/Vite client, Express API, MongoDB/Mongoose persistence, Zod boundary validation and domain-oriented API modules. See the repository's architecture and security documents for the authoritative implementation details. API contracts and lifecycle rules should remain server-enforced; the browser is not an authorization boundary.

## Security, privacy & operational controls

- Derive organization scope from the authenticated membership; never accept a client-supplied tenant identifier as authority.
- Apply least-privilege permissions to registry, planning, work-order, inventory and review actions.
- Preserve immutable event/history records for operationally significant transitions.
- Keep secrets out of source control; use HTTPS, secure cookie settings, managed secrets, backups and monitored deployments in shared environments.
- Treat aviation maintenance records as safety-relevant and require qualified personnel and approved source data.

## Quality and local verification

Run the existing repository scripts: `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`. CI results should be checked on the corresponding branch/PR; README statements do not replace a successful CI run.

## Illustrative dashboard gallery

The following 12 dashboard concepts are **illustrative UI mockups**, not captured production screens, live data, or proof that every visual control is implemented. All sample figures and records are fictional. They are included to communicate the intended information architecture.

![AeroMaint — twelve illustrative dashboard screens, arranged vertically](docs/assets/dashboard-gallery.svg)

### Gallery index

1. Fleet operations overview — fleet status and maintenance workload.
2. Aircraft registry — aircraft identity and lifecycle records.
3. Component traceability — installed component and serial visibility.
4. Maintenance planning — due-item horizon and planning workload.
5. Inspection workspace — inspection templates, findings and completion.
6. Work-order command center — priority, assignment and lifecycle.
7. Technician execution — tasks, hours and review hand-off.
8. Parts and inventory — lots, availability and expiry watch.
9. Material reservations — work-order allocation and issue controls.
10. Maintenance history — approved close-out snapshots.
11. Reliability intelligence — descriptive repeat-work trends.
12. Audit and governance — membership, permissions and event history.

## Roadmap & honest scope

Use the milestone sections above and `docs/ROADMAP.md` as the source of truth for delivered functionality. Potential next increments include controlled evidence-storage integration, verified usage-counter ingestion, stronger concurrency controls for inventory, observability, backup/restore drills and independent aviation-domain/security review. These are roadmap candidates, not claims of completed functionality.

## Production-readiness checklist

Before any real operational use, complete threat modelling, independent security review, secrets management, TLS, rate-limit and abuse testing, database backup/restore drills, audit retention policy, observability/alerting, disaster recovery, accessibility review and validation by qualified aviation stakeholders. This portfolio project is not an approved maintenance or airworthiness system.
