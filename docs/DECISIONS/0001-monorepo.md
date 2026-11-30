# ADR 0001: Use an npm-workspaces monorepo

- **Status:** Accepted
- **Date:** 2026-11-30

## Context

The product requires a separately deployable React frontend and Node.js API while sharing one repository, one dependency installation, and consistent quality checks.

## Decision

Use npm workspaces with `apps/web` and `apps/api`. Keep domain logic and persistence in the API. Keep the browser application as a client of versioned HTTP endpoints.

## Consequences

- One root command can install dependencies and run quality checks.
- Frontend and API can be built and deployed independently.
- Cross-app shared contracts can be introduced later as a dedicated workspace package when real duplication appears.
- The monorepo does not imply that the applications share runtime secrets or database access.
