# Deploy

```bash
cp deploy/.env.example deploy/.env

# data plane (Postgres + Redis + MinIO — required for media)
docker compose -f deploy/docker-compose.yml up -d postgres redis minio

# full stack (api + worker + deps)
docker compose -f deploy/docker-compose.yml up --build
```

Local SPA: `pnpm --filter @vertexidea/web dev` proxies `/api` → `http://127.0.0.1:3001`.

The login backdrop is static WebP under `apps/web/public/login-wall` and is copied into `dist` with the SPA. Include `deploy/nginx-spa.inc.conf` in the site that serves that build: gzip covers JS/CSS, and the photos are sent as-is.

Postgres init mounts `0001`–`0003` SQL on first boot. Existing volumes need:

```bash
psql "$DATABASE_URL" -f packages/db/migrations/0002_object_storage.sql
psql "$DATABASE_URL" -f packages/db/migrations/0003_provider_channels.sql
```

Mail has two modes. `MAIL_DELIVER=direct` (the default, including the Hong Kong test server) opens SMTP from the API process. `MAIL_DELIVER=relay` posts the message to a second process that owns the egress IP.

Run that process only on the mainland host. Copy `deploy/mail-relay.env.example` to `deploy/mail-relay.env`, keep `HOST=127.0.0.1`, and install `deploy/vertexidea-mail-relay.service`. nginx terminates TLS, and the firewall allows only the Hong Kong API server. Set the same `MAIL_RELAY_TOKEN` and an `https` `MAIL_RELAY_URL` on the API. The relay stores nothing: no database, no verification codes.
