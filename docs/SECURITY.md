# Security

## Baseline controls

- Helmet security headers are enabled.
- CORS is restricted to the configured frontend origin.
- JSON request bodies are limited to 1 MB.
- API requests are rate limited.
- Environment variables are validated at startup.
- Production error responses do not expose internal exception messages.
- Secrets and environment files are excluded from version control.

## Required before production

- Add authentication with short-lived access tokens and secure refresh-token rotation.
- Store refresh-token hashes, support revocation, and rotate on use.
- Add server-enforced organization membership and granular RBAC.
- Apply tenant scoping to every tenant-owned read and write operation.
- Add CSRF protections if browser authentication uses cookies.
- Add request correlation IDs, structured redacted logs, and security event monitoring.
- Add dependency scanning, secret scanning, and container image scanning.
- Define backups, retention, restore tests, incident response, and key rotation.
- Integrate object storage using private buckets, short-lived signed URLs, content validation, and malware scanning where appropriate.

## Aviation and customer data

Do not use real aircraft records, maintenance release data, personal information, supplier credentials, or customer documents in development fixtures. Use synthetic data only. Do not claim FAA, EASA, Part-145, or other regulatory compliance based only on application features.

## Vulnerability reporting

Please report vulnerabilities privately to the repository owner rather than publishing exploit details in an issue.
