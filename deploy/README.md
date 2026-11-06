# Deploy

```bash
cp deploy/.env.example deploy/.env

# data plane (Postgres + Redis + MinIO — required for media)
docker compose -f deploy/docker-compose.yml up -d postgres redis minio

# full stack (api + worker + deps)
docker compose -f deploy/docker-compose.yml up --build
```

Local SPA: `pnpm --filter @vertexidea/web dev` proxies `/api` → `http://127.0.0.1:3001`.

Postgres init mounts `0001_init.sql` and `0002_object_storage.sql` on first boot. Existing volumes need:

```bash
psql "$DATABASE_URL" -f packages/db/migrations/0002_object_storage.sql
```
