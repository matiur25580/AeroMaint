# Milestone 5 — Parts Master, Supplier & Procurement

## Delivered
- Tenant-scoped part master with unique organization part numbers, manufacturer/category, unit of measure, serial-control flag, shelf-life metadata and reorder thresholds.
- Tenant-scoped suppliers and inventory locations with unique organization codes.
- Draft purchase orders with supplier, currency, expected delivery metadata and validated part/quantity/cost lines.
- Explicit draft-to-submitted purchase-order transition.
- Receiving only against submitted/partially received purchase orders; received quantities cannot exceed the outstanding line quantity.
- Receiving creates inventory lots with supplier, purchase order, lot/serial number, location, expiry and certificate-reference metadata.
- Serialized parts are received one serial number per receipt and serial numbers are unique within an organization.
- Stock receipts append a stock movement ledger entry. Inventory is tenant-scoped and indexes support part, location, lot and condition lookups.

## API
- GET/POST /api/v1/inventory/parts
- GET/POST /api/v1/inventory/suppliers
- GET/POST /api/v1/inventory/locations
- GET/POST /api/v1/inventory/purchase-orders
- POST /api/v1/inventory/purchase-orders/:purchaseOrderId/submit
- POST /api/v1/inventory/purchase-orders/:purchaseOrderId/receive
- GET /api/v1/inventory/lots

## Authorization
- inventory:read — owner, admin, maintenance_manager, technician and viewer.
- inventory:manage — owner, admin and maintenance_manager.
- procurement:manage — owner, admin and maintenance_manager.
- Every query and write is scoped to the authenticated organization; client-supplied organization IDs are not accepted.

## Boundaries
No supplier accreditation, certificate authenticity verification, airworthiness release, approved-parts eligibility decision, customs/tax workflow, supplier portal, payment, work-order reservation, stock issue/transfer/adjustment or file upload. Certificate and receiving references are metadata only. This is not an aviation-approved inventory or maintenance release system.