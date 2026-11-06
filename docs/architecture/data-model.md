# Data model (Postgres + Redis)

## Postgres (authority)

See `packages/db` schema + `migrations/0001_init.sql`.

Tenancy on owned resources: `org_id`, `project_id`, `user_id`. Soft `provider_key` / `provider_ref` on jobs (nullable).

Wallet + `points_ledger` mutate in the same transaction; Redis quota uses reserve → commit/rollback.

## Redis (hot path)

| Key | Role |
|---|---|
| `idx:{org}:{type}:inv:{token}` | Inverted search SET |
| `idx:{org}:{type}:doc:{id}` | Doc HASH |
| `idx:{org}:{type}:ordered` | ZSET recency |
| `quota:org:{orgId}` | HASH balance/reserved |
| `job:active:{orgId}` | Active job counter |
| `idem:{user}:{route}:{key}` | Idempotency replay |
| `sess:{tokenHash}` | Session cache |
| `sse:job:{id}` / `sse:user:{id}` | Pub/Sub live fanout |
| `sse:job:{id}:buf` / `sse:user:{id}:buf` | Redis Stream catch-up buffer (`MAXLEN ~ 256`) |
| `sse:job:{id}:seq` / `sse:user:{id}:seq` | Monotonic SSE `seq` counter |
| BullMQ `queue-jobs` | Job execution |

Search ranking reuses `@vertexidea/shared/algo/server` `createEntityIndex` / `searchRank`.
