# `@vertexidea/mock`

MSW authority layer for Vertexidea **v0.0.0**. Simulates `/api/v0` with Bearer auth, Idempotency-Key writes, and `@vertexidea/shared/algo/server` for search/page/summary/notifications/quota.

## Vite (browser)

```ts
import { startMockWorker } from '@vertexidea/mock/browser'
import { MockToken } from '@vertexidea/mock'

await startMockWorker({ quiet: true })
// Client uses Authorization: Bearer vertexidea-mock-user
```

## Well-known tokens

| Token | Behavior |
|---|---|
| `vertexidea-mock-user` | Standard demo user |
| `vertexidea-mock-admin` | Admin role |
| `vertexidea-mock-forbidden` | Authenticated GETs OK; writes → 403 |

## Handlers

- `GET /api/v0/me`
- `GET /api/v0/me/points-ledger`
- `GET|POST /api/v0/notifications` (+ read-all / `:id/read`)
- `GET /api/v0/workbench/summary`
- `GET|POST /api/v0/products`
- `GET|POST /api/v0/templates`
- `GET|POST /api/v0/assets`
- `GET|POST /api/v0/jobs`, `GET /api/v0/jobs/:id`
