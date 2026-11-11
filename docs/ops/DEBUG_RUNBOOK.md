# Debug runbook — API foundation

## 1. Environment

```bash
cp deploy/.env.example deploy/.env
docker compose -f deploy/docker-compose.yml up -d postgres redis minio
# ports: Postgres 5432, Redis 6379, MinIO 9000/9001, API 3001
# Web: pnpm --filter @vertexidea/web dev (Vite proxies /api → :3001; no MSW)
```

Seed on API boot (`SEED_ON_BOOT=true`): org `org_demo`, project `proj_demo`, super-admin email `123@123.com` / `123456` (no phone). Any account can sign in with a bound phone or a bound email.

## 2. Health

```bash
curl -s http://127.0.0.1:3001/health
curl -s http://127.0.0.1:3001/ready
```

`/ready` fails if PG or Redis ping fails.

## 3. Auth

```bash
TOKEN=$(curl -s -X POST http://127.0.0.1:3001/api/v0/auth/login \
  -H 'content-type: application/json' \
  -d '{"phone":"123@123.com","password":"123456"}' | jq -r .data.token)
curl -s http://127.0.0.1:3001/api/v0/me -H "Authorization: Bearer $TOKEN"
```

## 4. Job + SSE

```bash
# terminal A — SSE
curl -N http://127.0.0.1:3001/api/v0/jobs/JOB_ID/events -H "Authorization: Bearer $TOKEN"

# terminal B — create (needs worker running)
curl -s -X POST http://127.0.0.1:3001/api/v0/jobs \
  -H "Authorization: Bearer $TOKEN" \
  -H "Idempotency-Key: $(uuidgen)" \
  -H 'content-type: application/json' \
  -d '{"module":"imagegen","feature":"creative","input":{"prompt":"demo"}}'
```

Trace: API `requestId` → PG `jobs.id` → Redis `queue:jobs` → worker logs → `sse:job:{id}`.

## 5. Quota / idempotency

```bash
redis-cli HGETALL quota:org:org_demo
redis-cli KEYS 'idem:*'
psql "$DATABASE_URL" -c 'select * from wallets; select * from points_ledger order by created_at desc limit 5;'
```

## 6. Product Redis search

Create product with Idempotency-Key, then `GET /api/v0/products?q=name`.

Rebuild: call product create/update (indexes on write). Full rebuild helper: `ProductService.reindexProject`.

## 7. Common failures

| Symptom | Check |
|---|---|
| `/ready` 500 | `docker compose ps`; PG/Redis health |
| Job stuck queued | worker process up? BullMQ `queue:jobs` |
| No SSE events | worker publish; Redis pub/sub; proxy buffering |
| VERTEX_QUOTA | wallet balance + `quota:org:*` reserved |
| Double charge | Idempotency-Key missing/changed on retry |

**Do not** disable auth or hand-edit wallets in shared environments without audit rows.
