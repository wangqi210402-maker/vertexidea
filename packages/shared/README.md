# `@vertexidea/shared`

Vertexidea API contracts, domain DTOs (no secrets), module manifests, and pure algorithms.

## Import rules

| Consumer | Allowed | Forbidden |
|---|---|---|
| `apps/web` | `@vertexidea/shared`, `@vertexidea/shared/api`, `/modules`, `/domain`, `/algo/client` | `@vertexidea/shared/algo/server` |
| `packages/mock`, `apps/api` | all of the above **plus** `@vertexidea/shared/algo/server` | — |

`algo/server` holds authoritative business primitives (search, pagination, job aggregation, quota). Web must consume results via HTTP (`/api/v0`), never by importing server algo.

## Scripts

```bash
pnpm --filter @vertexidea/shared test
pnpm --filter @vertexidea/shared typecheck
```
