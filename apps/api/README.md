# `@vertexidea/api`

Trusted Fastify modular monolith + BullMQ worker. MSW (`packages/mock`) remains the SPA default authority until cutover acceptance.

## Run locally

```bash
cp deploy/.env.example deploy/.env
docker compose -f deploy/docker-compose.yml up -d postgres redis

pnpm install
pnpm --filter @vertexidea/api dev
pnpm --filter @vertexidea/api dev:worker
```

- Health: `GET http://127.0.0.1:3001/health`
- Ready: `GET http://127.0.0.1:3001/ready`
- Login: `demo@vertexidea.local` / `demo1234`

## Layout

```
src/
  main.ts / app.ts / config/
  infra/          # pg, redis, quota, idempotency, search-index
  http/           # envelope, errors, routes
  modules/        # identity, tenancy, billing, catalog, jobs, providers, notify, realtime, admin
  workers/        # entry.worker.ts + job.processor
```

Dependency direction: `http → modules → ports → infra`.
