# AeroMaint

**Enterprise Aircraft Maintenance & MRO Operations Platform**

AeroMaint is a TypeScript-first MERN application foundation for aviation maintenance organizations, MRO providers, and fleet operators. Its long-term product scope is to coordinate aircraft and component records, maintenance planning, inspections, work orders, parts traceability, technician workflows, and auditable operational reporting.

> **Project status:** Milestone 1 — enterprise application foundation. This repository is being built incrementally. Features are documented as planned until implemented and verified; this README does not claim aviation certification, regulatory approval, predictive AI, or production readiness.

## Product vision

Provide one secure operational workspace for:
- Aircraft and component registries with traceable identities and lifecycle states.
- Scheduled and unscheduled maintenance planning, inspections, findings, and work orders.
- Parts, inventory, supplier records, and maintenance evidence references.
- Technician assignments, approvals, operational dashboards, and audit history.
- Organization-scoped access with explicit roles and permissions.

## Technology

- **Frontend:** React, TypeScript, Vite
- **Backend:** Node.js, Express, TypeScript
- **Data:** MongoDB, Mongoose
- **Validation:** Zod
- **Quality:** ESLint, Prettier, Vitest, Supertest
- **Delivery:** Docker Compose and GitHub Actions

## Repository layout

```text
AeroMaint/
├── apps/
│   ├── api/                 # Express API
│   └── web/                 # React application
├── docs/                    # Architecture, security, roadmap
├── .github/workflows/       # CI
├── docker-compose.yml
└── package.json             # npm workspaces
```

## Getting started

### Prerequisites
- Node.js 20.19+ (or 22.12+)
- npm 10+
- Docker Desktop (optional, for MongoDB)

### Install

```bash
npm install
cp apps/api/.env.example apps/api/.env
```

Set `MONGODB_URI` and other values in `apps/api/.env`. Do not commit real credentials.

### Run MongoDB

```bash
docker compose up -d mongodb
```

### Start development servers

```bash
npm run dev
```

- Web application: http://localhost:5173
- API: http://localhost:4000
- Health endpoint: http://localhost:4000/api/v1/health

### Quality checks

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Engineering principles

1. Tenant context must be derived from the authenticated server-side identity, never trusted from a client-supplied organization ID.
2. Validate untrusted input at API boundaries and return consistent, non-sensitive errors.
3. Keep business rules in domain/service layers rather than route handlers.
4. Record auditable changes for operationally significant actions.
5. Treat aviation records as safety-relevant data: retain provenance and avoid claiming regulatory compliance without a validated compliance program.
6. Do not store uploaded files directly in the application database; use a controlled object-storage integration with authorization and evidence metadata.

## Security

Report suspected vulnerabilities privately to the repository maintainer. Never commit API keys, passwords, private certificates, production data, or real aircraft/customer records. See [Security](docs/SECURITY.md).

## Roadmap

See [Roadmap](docs/ROADMAP.md) and [Architecture](docs/ARCHITECTURE.md). The initial milestone establishes the monorepo, API health check, frontend shell, configuration validation, local development environment, tests, and CI baseline. Domain modules will follow in separate milestones.

## Disclaimer

AeroMaint is a software engineering portfolio project. It is not an approved maintenance program, maintenance release system, aircraft airworthiness determination tool, or substitute for approved maintenance data and qualified personnel.
