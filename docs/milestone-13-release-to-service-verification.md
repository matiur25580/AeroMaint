# M13 — Maintenance Release-to-Service Verification

## Outcome
Introduce a controlled, auditable review before an aircraft maintenance work package is internally marked released to service.

## Acceptance criteria
- Create a tenant-scoped release review linked to an aircraft, maintenance work order, and completed task/evidence records.
- Snapshot applicable task completion, deferred-item references, parts traceability metadata, and authorized certifier assignment.
- Validate mandatory task/evidence completion and identify unresolved discrepancies deterministically.
- Require an authorized independent reviewer/certifier decision: accepted, rejected, or rework required, with rationale and timestamp.
- Prevent release approval when required tasks or mandatory evidence are incomplete; preserve prior decisions and amendments.
- Use optimistic concurrency and append-only actor-attributed review events.
- Add bounded APIs, a release review queue/detail workflow, and tests for eligibility, RBAC, tenant isolation, and stale decisions.

## Boundaries
This is an internal workflow record, not an airworthiness certificate or legal release-to-service authority. No aircraft systems integration, flight control, regulator submission, or automated technical sign-off.