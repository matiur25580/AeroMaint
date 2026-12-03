# M10 — Inspection finding disposition governance

## Purpose
Provide an auditable, tenant-scoped management review for unresolved inspection findings. A disposition records a proposed corrective-action plan or a time-bounded deferral rationale and routes it to an independent maintenance manager.

## Controls
- The finding and its inspection/asset provenance are resolved from the server-side tenant record; clients cannot supply organization or asset ownership.
- Corrective-action proposals require a meaningful plan. Deferrals require a detailed rationale and a review date within 90 days.
- Evidence is represented only by approved `vault://`, `s3://`, or `gs://` references; this workflow does not upload or serve files.
- Only unresolved findings can receive a disposition; one disposition is allowed per finding.
- The requester cannot review their own submission. Review decisions are approve, reject, or request revision and include a reason.
- State changes append actor-attributed events and use conditional updates to prevent competing decisions.

## API
| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/v1/finding-dispositions?page=1&limit=25&status=submitted` | Tenant-scoped disposition register |
| POST | `/api/v1/finding-dispositions` | Submit a corrective-action proposal or deferral |
| PATCH | `/api/v1/finding-dispositions/:id/decision` | Independent manager decision |

## Boundaries
Approval records an internal maintenance-management disposition only. It does not change the source finding automatically, authorize a maintenance release, establish airworthiness, replace approved maintenance data or engineering review, or certify regulatory compliance. Operators must continue to follow their approved procedures and qualified-personnel requirements.
