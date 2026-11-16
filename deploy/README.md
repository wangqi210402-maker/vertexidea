# Deploy

```bash
cp deploy/.env.example deploy/.env

# data plane (Postgres + Redis + MinIO — required for media)
docker compose -f deploy/docker-compose.yml up -d postgres redis minio

# full stack (api + worker + deps)
docker compose -f deploy/docker-compose.yml up --build
```

Local SPA: `pnpm --filter @vertexidea/web dev` proxies `/api` → `http://127.0.0.1:3001`.

## Hong Kong live publish (`shoes` → `/opt/vertexidea`)

The「有新版本」dialog compares the SPA-baked `VITE_APP_RELEASE` to `GET /api/v0/system/release` (`release.json`). They must match.

**Required (agents and humans):**

```powershell
# from repo root, after commit (Windows PowerShell or pwsh)
powershell -NoProfile -ExecutionPolicy Bypass -File deploy/push-shoes.ps1
# optional migrations:
powershell -NoProfile -ExecutionPolicy Bypass -File deploy/push-shoes.ps1 -Migrations @('packages/db/migrations/0020_sms_settings.sql')
```

On the host after source is already synced:

```bash
bash deploy/remote-publish.sh
# bash deploy/remote-publish.sh packages/db/migrations/0020_sms_settings.sql
```

`remote-publish.sh` always:

1. Writes the same stamp to `release.json` (and `current/release.json` when present)
2. Builds with `VITE_APP_RELEASE=<that stamp>`
3. Restarts api/worker and asserts API release + dist stamp match. `restart-api.sh` keeps `vertexidea-api.socket` listening on `127.0.0.1:3001`, so a publish does not answer connection refused while the process restarts. The first publish that installs the socket SIGKILLs the old process once to hand the port over.

Confirm live `deploy/.env` has `SEED_ON_BOOT=false` (gitignored; `push-shoes` does not overwrite it). Channel/proxy Admin settings live in Postgres — boot seed must not re-run on every publish.

**FAIL if** you only run `vite build` on the host, or refresh `dist` without rewriting a matching `release.json`. That recreates the update-dialog loop.

Multi-release rollback layout: `deploy/update.sh publish|rollback` (keeps `releases/`).

The login backdrop is static WebP under `apps/web/public/login-wall` and is copied into `dist` with the SPA. Include `deploy/nginx-spa.inc.conf` in the site that serves that build: gzip covers JS/CSS, and the photos are sent as-is.

Postgres init mounts `0001`–`0003` SQL on first boot. Existing volumes need:

```bash
psql "$DATABASE_URL" -f packages/db/migrations/0002_object_storage.sql
psql "$DATABASE_URL" -f packages/db/migrations/0003_provider_channels.sql
```

Mail has two modes. `MAIL_DELIVER=direct` (the default, including the Hong Kong test server) opens SMTP from the API process. `MAIL_DELIVER=relay` posts the message to a second process that owns the egress IP.

Run that process only on the mainland host. Copy `deploy/mail-relay.env.example` to `deploy/mail-relay.env`, keep `HOST=127.0.0.1`, and install `deploy/vertexidea-mail-relay.service`. nginx terminates TLS, and the firewall allows only the Hong Kong API server. Set the same `MAIL_RELAY_TOKEN` and an `https` `MAIL_RELAY_URL` on the API. The relay stores nothing: no database, no verification codes.
