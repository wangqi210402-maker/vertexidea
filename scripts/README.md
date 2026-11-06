# Smoke scripts (local API foundation)

Actionable local checks for a future `apps/api` — **no real provider calls**. Safe when the API is down (clear `ECONNREFUSED` / unreachable messages).

| Script | Purpose |
|---|---|
| `smoke-api.mjs` | `GET /health` (+ default `/ready`), optional login, optional create-job placeholder |
| `sse-listen.mjs` | Connect to SSE (`/api/v0/events`), print events, exit on `job.succeeded` / `job.failed` / `job.terminal` or timeout |
| `load-placeholder.mjs` | Prints autocannon / k6 one-liners (does not run load) |

Default `BASE_URL=http://127.0.0.1:3000`.

## npm scripts (root)

```bash
pnpm smoke:api
pnpm smoke:sse
pnpm smoke:load-help
```

## Copy-paste (if package.json is mid-rewrite)

```bash
node scripts/smoke-api.mjs
PROJECT_ID=<uuid> TOKEN=<bearer> node scripts/sse-listen.mjs
node scripts/load-placeholder.mjs
```

### apps/api (copy-paste — package.json may be mid-rewrite)

```json
"smoke:api": "node ../../scripts/smoke-api.mjs",
"smoke:sse": "node ../../scripts/sse-listen.mjs",
"smoke:load-help": "node ../../scripts/load-placeholder.mjs"
```

Local `tsx` API often uses `PORT=3001` (`apps/api` env default); Compose/runbook examples use `3000`.

## Examples

```bash
# Health only
BASE_URL=http://127.0.0.1:3000 pnpm smoke:api

# Health + readiness (defaults: /health and /ready)
pnpm smoke:api
# Skip ready: READY_PATH= pnpm smoke:api

# Login (fixture accounts when mock/API supports them)
EMAIL=demo@vertexidea.local PASSWORD=demo1234 SMOKE_LOGIN=1 pnpm smoke:api

# Login + create job placeholder (Idempotency-Key auto-generated)
TOKEN=vertexidea-mock-user SMOKE_CREATE_JOB=1 pnpm smoke:api

# SSE listen (exit on terminal job event or 60s timeout)
PROJECT_ID=00000000-0000-0000-0000-000000000001 \
  TOKEN=… TIMEOUT_MS=60000 pnpm smoke:sse

# Full SSE URL override (user channel or job channel)
node scripts/sse-listen.mjs --url 'http://127.0.0.1:3001/api/v0/events'
node scripts/sse-listen.mjs --url 'http://127.0.0.1:3001/api/v0/jobs/JOB_ID/events'
```

## Expected routes (apps/api foundation)

| Check | Method / path |
|---|---|
| Liveness | `GET /health` (`HEALTH_PATH`) |
| Readiness | `GET /ready` (`READY_PATH`, default on; set empty to skip) |
| Login | `POST /api/v0/auth/login` |
| Create job | `POST /api/v0/jobs` + `Authorization` + `Idempotency-Key` |
| SSE | `GET /api/v0/events` or `GET /api/v0/jobs/:id/events` + Bearer |

SSE event kinds (shared): `job.progress`, `job.succeeded`, `job.failed`, `job.chunk`, `heartbeat`.
