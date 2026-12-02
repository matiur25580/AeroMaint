# AeroMaint Milestones 7–8 — Work-order materials and maintenance history

## Milestone 7: Work-order material reservation and controlled issue
- A maintenance manager can reserve quantities from organization-scoped, active, serviceable, non-expired inventory lots against an open or assigned work order.
- Reservation checks the part master, lot condition, expiry and current available balance; serialized parts can only be reserved one unit at a time.
- Reservations increase the lot's reserved quantity without reducing on-hand stock. A reservation can be issued to an assigned/in-progress work order or released back to available stock.
- Issue reduces on-hand and reserved quantities and creates an append-only stock movement with type `issue`, reference type `work_order`, the work-order ID and actor.
- Only the assigned technician or an authorized maintenance role can issue; only maintenance planning managers can reserve/release.
- Work orders cannot be cancelled or closed while reservations remain active or in an in-progress transition state.
- Material reservations and issue/release actions are included in work-order event history.

## Milestone 8: Immutable maintenance history and repeat-work reporting
- Closing an independently approved work order creates one immutable maintenance record containing work-order, asset identity, task completion, actual hours, reviewer, closer, and source usage-counter snapshots.
- A linked maintenance due item is marked completed when the associated work order is closed.
- History is searchable by asset type and asset ID, paginated and organization-scoped. Technicians see records for work orders assigned to them.
- A descriptive reliability summary reports closed work-order counts, recorded actual hours, work-order distribution by asset type/priority and assets with multiple closed work orders in a rolling 90-day window.
- Repeat-work metrics are descriptive review signals only; no failure probability, remaining useful life, MTBF, airworthiness, or predictive maintenance claim is made.

## API surface
- GET/POST /api/v1/work-orders/:workOrderId/material-reservations
- POST /api/v1/work-orders/:workOrderId/material-reservations/:reservationId/issue
- POST /api/v1/work-orders/:workOrderId/material-reservations/:reservationId/release
- GET /api/v1/maintenance/history?page=1&limit=20
- GET /api/v1/maintenance/history?assetType=aircraft&assetId=:assetId
- GET /api/v1/maintenance/reliability/summary

## Safety, authorization and data integrity
- Tenant scope comes from the authenticated organization membership; every lot, part, work order and maintenance record lookup is tenant-scoped.
- Lot reservation and issue use conditional database updates to prevent available/reserved quantities from crossing their recorded balances. A stock movement is immutable and linked to the work order.
- Independent work-order approval remains mandatory. The creator and assigned technician cannot approve or close their own work.
- Closed maintenance records are immutable and unique per organization/work order. They snapshot recorded asset usage counters at close-out; they are not a live telemetry source.

## Explicit limitations
- No purchase ordering, external supplier integration, part return-to-stock, installation/removal confirmation, serialized-component fitment validation, repair vendor return, or automatic replenishment is added here.
- Reservation, lot update, movement creation and work-order updates span multiple MongoDB documents. Conditional updates and compensating updates reduce risk, but production financial/safety-critical use requires replica-set transactions, reconciliation tooling and operational review.
- Actual stock issue means inventory is issued to a work order; it does not certify installation or authorize aircraft return to service.
- No approved maintenance release, airworthiness determination, regulatory certification, digital signature, predictive model or external telemetry integration is implemented.
- Use synthetic data until qualified aviation-domain review, approved maintenance-data integration, security review, retention policy and production operations controls are complete.