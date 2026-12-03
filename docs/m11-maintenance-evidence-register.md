# Milestone 11 — Maintenance Evidence Register & Provenance

## Purpose
Maintain a tenant-scoped register of evidence metadata linked to an immutable, independently closed maintenance record. The register preserves provenance without claiming that AeroMaint stores, validates, or serves underlying files.

## Delivered capability
- Register evidence against a maintenance record belonging to the active organization.
- Derive work-order and aircraft/component provenance from the server-side maintenance record; clients cannot supply tenant, asset, or work-order identifiers.
- Capture category, label, description, storage reference, media type, byte size, optional SHA-256 digest, and capture timestamp.
- Accept only vault://, s3://, and gs:// references; reject arbitrary web URLs, traversal segments, whitespace, query strings, and fragments.
- Tenant-scoped bounded pagination with category, status, asset type, and source-record filters.
- Preserve registration and withdrawal events with actor and timestamp. Withdrawal is a soft transition, requires maintenance-planning management permission, and cannot be performed by the original registrant.
- Keep provenance metadata immutable after registration; evidence records are never deleted by this workflow.

## API
- GET /api/v1/maintenance/evidence?page=1&limit=25&category=inspection&status=active
- POST /api/v1/maintenance/evidence
- PATCH /api/v1/maintenance/evidence/:id/withdraw

Authenticated active organization membership is required. Reads require maintenance:read, registration requires maintenance:write, and withdrawal requires maintenance:planning:manage.

## Operational and security boundaries
This is a metadata register and storage-integration boundary only. It does not upload, download, proxy, inspect, virus-scan, or serve files; validate evidence authenticity or technical correctness; provide legal retention guarantees; execute maintenance release; or determine airworthiness. A storage adapter, malware scanning, retention policy, and aviation/domain validation require separate implementation and review.
