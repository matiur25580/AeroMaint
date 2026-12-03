# Milestone 12 — Independent Maintenance Evidence Review

## Purpose
Add a reasoned, independent review decision to the M11 maintenance evidence metadata register. Review records whether an authorized reviewer accepted or rejected the submitted metadata/reference for internal recordkeeping; it does not authenticate the underlying file or determine maintenance release.

## Delivered capability
- Evidence starts in `pending` review state for both new and existing records (Mongoose default applies to new records; records without the field are treated as pending by the review policy).
- A maintenance manager with `maintenance:planning:manage` can accept or reject an active evidence record with a required 12–1,000 character reason.
- The original registrant cannot review their own evidence (segregation of duties).
- Each evidence record can receive only one review decision. A withdrawn or already-reviewed record cannot be reviewed again.
- Review status, reviewer, timestamp and note are stored with an append-only `reviewed` event.
- The review update uses a tenant-scoped conditional write to prevent concurrent duplicate decisions.
- Evidence register listing supports a `reviewStatus=pending|accepted|rejected` filter and has a matching tenant-scoped index.

## API
- `PATCH /api/v1/maintenance/evidence/:id/review`
- Body: `{"decision":"accepted"|"rejected","note":"Reasoned review note of at least 12 characters"}`
- Add `reviewStatus` to `GET /api/v1/maintenance/evidence` to filter the review queue.

## Security and operational boundaries
- Tenant scope comes only from the authenticated organization context.
- Review requires `maintenance:planning:manage`; no client-supplied organization or reviewer identity is accepted.
- The registrant cannot review their own evidence.
- Review is a one-time internal metadata/reference disposition. It does not inspect, download, scan, or verify file contents, storage availability, cryptographic digest correctness, technical acceptability, regulatory compliance, maintenance release, or airworthiness.
- A rejection is an attestation outcome only; it does not automatically withdraw evidence or alter the immutable maintenance record.
