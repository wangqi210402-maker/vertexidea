# Backend target architecture

Status: **FE–BE cutover** — SPA talks to `apps/api` (Vite `/api` proxy). MSW is **not** the authority.

## Role

`apps/api` is the trusted HTTP service behind `/api/v0`, preserving envelopes, error codes, Bearer auth, and Idempotency-Key semantics from `@vertexidea/shared`.

## Shape

```
Client (apps/web)
  → Vite proxy /api → apps/api :3001
      → modules → ports → infra (Postgres, Redis, BullMQ, MinIO/S3)
      → ProviderPort → StubProvider (writes media to object store)
```

## Process topology

- **api** — short HTTP + SSE subscribe
- **worker** — BullMQ job consumer, StubProvider, quota commit/rollback, SSE publish, object put
- **postgres:16** — durable SoT
- **redis:7** — hot-read cache, search index, quota, idempotency, queues, SSE fanout
- **minio** — private bucket for assets / job outputs (signed URLs)

## How to run (local)

```bash
cp deploy/.env.example deploy/.env
docker compose -f deploy/docker-compose.yml up -d postgres redis minio

# Apply pending SQL migrations as needed (0002…0005)
psql "$DATABASE_URL" -f packages/db/migrations/0002_object_storage.sql
psql "$DATABASE_URL" -f packages/db/migrations/0003_provider_channels.sql
psql "$DATABASE_URL" -f packages/db/migrations/0004_egress_proxies.sql
psql "$DATABASE_URL" -f packages/db/migrations/0005_user_account_status.sql

pnpm install
pnpm --filter @vertexidea/api dev
pnpm --filter @vertexidea/api dev:worker
pnpm --filter @vertexidea/web dev
```

Demo super-admin login: `123@123.com` / `123456` (typed into the phone field). Other users use a phone.

Health: `GET /health`, ready: `GET /ready`

## Related

- `docs/architecture/data-model.md`
- `docs/architecture/object-storage.md`
- `docs/architecture/realtime-sse.md`
- `docs/architecture/provider-port.md`
- `docs/ops/DEBUG_RUNBOOK.md`
