---
name: vertexidea-mock-contract
description: >-
  DEPRECATED after FE–BE cutover. Product HTTP authority is apps/api.
  Kept only as a pointer so agents do not revive MSW for happy path.
---

# Mock contract — deprecated

`packages/mock` has been **removed**. SPA talks to `apps/api` via Vite `/api` proxy.

## Use instead

1. Contract DTOs / paths in `@vertexidea/shared`
2. Implement handlers in `apps/api` (Bearer + Idempotency-Key + envelopes)
3. Wire `apps/web` HTTP client only

See: `docs/architecture/backend-target.md`, skill `vertexidea-feature-extension`, rule `50-api-mock` / `05-rule-sync`.
