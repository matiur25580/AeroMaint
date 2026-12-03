# M13 — Maintenance Release-to-Service Verification

## Purpose and boundary
This milestone adds an auditable internal review of a closed maintenance work package. It is a software governance record only: it is not an airworthiness certificate, legal maintenance release, regulatory submission, or authority to return an aircraft to flight.

## Workflow
1. A maintenance manager proposes a review against an immutable tenant-scoped maintenance record and assigns an active organization owner, admin, or maintenance manager as certifier.
2. The API re-reads the source work order, task snapshot, evidence register and work-order material records. It blocks proposals unless the work order is closed, at least one task exists and all tasks are complete, every registered evidence item is active and accepted, and no material remains reserved/in transition.
3. The API stores a snapshot of task completion, evidence provenance/review state, and part/lot/quantity/status metadata.
4. Only the assigned certifier can decide. The certifier must differ from the proposer and the source work-order reviewer and closer. Decisions are accepted, rejected, or rework_required and require a reason.
5. Acceptance revalidates eligibility and compares the current source snapshot with the proposal snapshot. Changed source records require a fresh proposal. Version-conditional writes prevent stale or duplicate decisions.

## API
- GET /api/v1/maintenance/release-reviews?page=1&limit=20&status=proposed
- GET /api/v1/maintenance/release-reviews/:id
- POST /api/v1/maintenance/release-reviews
  - maintenanceRecordId, assignedCertifierId, rationale
- PATCH /api/v1/maintenance/release-reviews/:id/decision
  - decision (accepted | rejected | rework_required), rationale, expectedVersion

All routes require authentication and derive organization scope from the active authenticated membership. No client-supplied organization ID is accepted. List pagination is bounded to 50 records.

## Integrity and security
- Unique organization/maintenance-record constraint prevents duplicate review records.
- Source task, evidence, material and asset references are derived from persisted records, not request payloads.
- Only active owner/admin/maintenance-manager memberships may be assigned as certifier.
- Certifier independence is enforced against proposer, source work-order reviewer and closer.
- Evidence must be active and independently accepted; active material reservations block review.
- Acceptance rechecks source eligibility and snapshot consistency. Decision writes use status, assigned certifier and expected version as compare-and-set predicates.
- Review events retain actor, action, rationale, version and timestamp.
- Evidence references remain metadata-only; this milestone does not upload, download, scan or validate file contents.

## Validation
Pure policy tests cover complete/incomplete work packages, evidence review state, material reservation state, certifier independence, reasoned decisions and stale versions. CI must pass typecheck, lint, tests and build on the exact PR head. Database-backed adversarial tenant and concurrent API integration tests remain required before calling this workflow fully verified.

## Explicit non-goals
No electronic signature, approved technical sign-off, airworthiness determination, regulator/OEM integration, flight-control operation, or real-world return-to-service authorization is implemented.
