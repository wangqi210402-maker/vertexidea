# Redis hot-read cache

Postgres is the durable authority. A user-facing read checks Redis first. Postgres runs for that query only when the hot entry is missing, and again when a create, update, or delete commits. The next identical read from the same user is a Redis hit.

Search, quota, idempotency, sessions, BullMQ, and SSE keep their own Redis keys. They are not stored in this cache.

## Keys

| Key | Value |
|---|---|
| `hot:{orgId}:{projectId}:{resource}:{queryHash}` | Signed DTO envelope `{ exp, gen, data }` for a project-shared read (assets, image sets, products, templates) |
| `hot:{orgId}:{projectId}:u:{userId}:{resource}:{queryHash}` | Same envelope for a per-user read that still belongs to one project (jobs, workbench) |
| `hot:{orgId}:u:{userId}:{resource}:{queryHash}` | Notification reads. Rows have no project id, so the key omits `projectId` |
| `hotidx:{orgId}:{projectId}:{resource}` | SET of active hot keys for that project resource |
| `hotidx:{orgId}:u:{userId}:notifications` | SET of that user's notification hot keys |
| `hotgen:{orgId}:{projectId}:{resource}` | Integer generation for a project resource |
| `hotgen:{orgId}:u:{userId}:notifications` | Generation for that user's notification keys |
| `hotlock:{hotKey}` | Singleflight lock, `SET NX PX`, refreshed while the holder loads |

`queryHash` is a sha256 prefix of the canonical query. Per-user project keys still sit in the project resource index, so one invalidation clears every user's copy of that resource. Notification keys sit in the user index above. A notification write clears that index and the current project's workbench key. Invalidation increments the generation, then `SMEMBERS` + `DEL`. It does not `SCAN` and it does not flush the database.

The envelope carries the resource generation. A write commits the payload and the index member only when that generation is unchanged, and a mismatched, missing, or unreadable generation is a miss.

Notification hot keys are per user in the org, because notification rows are not project-scoped. Workbench summary stays project-scoped.

## TTL

The envelope's `exp` is the logical expiry. The Redis key lives longer by a short grace window, so a logically expired entry can still be returned while one refresh runs. Logical TTL is 45s plus up to 20% jitter, and the whole Redis lifetime stays below `SIGNED_URL_TTL_SEC`. That lifetime is how long the list DTO stays hot. It does not decide how long image bytes stay in the browser. Catalog images under `aicgy/image/` are a stable URL (`docs/architecture/object-storage.md`). Tenant images stay on a short signature; the browser keeps that signature until it is about to expire, so opening the library again does not swap `<img src>` while the signature is still fresh.

A missing id is stored as `data: null` for about 20s (穿透 / penetration). The same id does not hit Postgres again. An id that is empty, too long, or outside `[A-Za-z0-9_-]` is rejected before it is cached. A loader that throws is not cached.

## Stampede and avalanche

- **击穿 / stampede.** One in-process flight and one Redis lock own a cold load of a given key. The lock TTL is 3s and the holder refreshes it until the load finishes. Waiters poll until a fresh envelope appears or the lock key is gone, and they do not start a second load while the lock is still held. If the lock is still held after about 30s, that waiter loads for itself without taking the lock, so a stuck holder cannot block the read forever. After logical expiry, callers receive the previous DTO and only one refresh runs.
- **雪崩 / avalanche.** TTL jitter keeps a batch of keys from expiring together. A write drops only that resource's index. There is no global flush.

If Redis is down, the read falls through to Postgres. Each process caps concurrent cold loads (default 8) so a cache outage does not stampede the database.

## Writes

The service commits Postgres, updates the search index when that resource has one, then increments that resource's hot generation and deletes its hot keys. The worker does the same for `jobs` and `workbench` when a job reaches a final status. Progress ticks stay in Redis and are overlaid on the cached snapshot, so they do not drop those keys. Quota, session, idempotency, and the search index itself are left alone.

Deleting an asset removes that card in the browser. The page does not reload the grid, so the other signed URLs stay as they are. The server still drops the asset hot keys. The next identical list is one cold load, and the one after that hits Redis.
