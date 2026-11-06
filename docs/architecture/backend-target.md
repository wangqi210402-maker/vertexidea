# Backend target architecture

Status: **foundation implemented** in `apps/api` + `packages/db` (v0.1.0 API). Local SPA traffic remains MSW (`packages/mock`) until a dedicated cutover acceptance.

## Role

`apps/api` is the trusted HTTP service behind `/api/v0`, preserving envelopes, error codes, Bearer auth, and Idempotency-Key semantics from `@vertexidea/shared`.

## Shape

```
Client (apps/web) — still MSW by default in v0.0.0
  → HTTPS /api/v0
      → apps/api (Fastify modular monolith)
          → modules → ports → infra (Postgres, Redis, BullMQ)
          → ProviderPort → StubProvider only
```

## Process topology

- **api** — short HTTP + SSE subscribe
- **worker** — BullMQ job consumer, StubProvider, quota commit/rollback, SSE publish
- **postgres:16** — durable SoT
- **redis:7** — search index, quota, idempotency, queues, SSE fanout
- **minio** — optional (`compose --profile object`)

## How to run (local)

```bash
# infra
cp deploy/.env.example deploy/.env
docker compose -f deploy/docker-compose.yml up -d postgres redis

# migrate (compose also mounts 0001_init.sql on first postgres boot)
psql "$DATABASE_URL" -f packages/db/migrations/0001_init.sql

# install
pnpm install

# API + worker (two terminals)
pnpm --filter @vertexidea/api dev
pnpm --filter @vertexidea/api dev:worker
```

Demo login: `demo@vertexidea.local` / `demo1234`

Health: `GET /health`, ready: `GET /ready`

Full stack: `docker compose -f deploy/docker-compose.yml up --build`

## Related

- `docs/architecture/data-model.md`
- `docs/architecture/realtime-sse.md`
- `docs/architecture/provider-port.md`
- `docs/ops/DEBUG_RUNBOOK.md`
