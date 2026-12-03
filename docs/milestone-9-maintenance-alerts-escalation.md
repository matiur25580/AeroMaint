# AeroMaint Milestone 9 — Maintenance alerts and escalation

## Scope

Milestone 9 adds a tenant-scoped, in-app management queue for maintenance due items. It turns existing due calculations into deduplicated operational alerts without introducing an external messaging dependency or claiming automated monitoring.

## Rules

- A due-soon maintenance item creates a `warning` alert.
- An overdue item creates a `high` alert.
- An item at least seven calendar days past its calendar due date creates a `critical` alert.
- An overdue item whose due condition is based only on hours/cycles remains high severity because the application has no verified timestamp for when the counter crossed its limit.
- Each organization/due-item pair has one alert. Re-evaluation refreshes the alert rather than duplicating it.
- When the due item is completed, becomes scheduled, or its source program/asset is no longer available in the tenant, an active alert is resolved. If the due condition returns later, the alert is reopened.
- Acknowledgement is a management action and does not itself clear or complete maintenance.

## API

- `POST /api/v1/maintenance/alerts/evaluate` — management-only evaluation of a bounded page of due items (maximum 250).
- `GET /api/v1/maintenance/alerts` — management-only, paginated inbox with status/severity filters (maximum 100 per page).
- `POST /api/v1/maintenance/alerts/:alertId/acknowledge` — management-only acknowledgement.

The server derives organization scope from the authenticated membership. Request bodies do not accept tenant identifiers. Alert records have a unique tenant/due-item index and supporting tenant/status/severity/asset indexes.

## UI

The maintenance manager workspace shows alert severity, status, asset identity, due date, and management actions. It is rendered only for sessions that include `maintenance:planning:manage`.

## Boundaries and future work

Evaluation is manually triggered; there is no background scheduler, email/SMS/push integration, notification delivery guarantee, predictive model, telemetry ingestion, or approved aviation release workflow. Seven-day escalation is a transparent deterministic rule, not a regulatory SLA. Organizations must continue to use approved maintenance data, qualified personnel, and their own operational procedures.
