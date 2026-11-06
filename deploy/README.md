# Deploy

```bash
cp deploy/.env.example deploy/.env

# data plane only
docker compose -f deploy/docker-compose.yml up -d postgres redis

# optional object storage
docker compose -f deploy/docker-compose.yml --profile object up -d minio

# full stack (api + worker + deps)
docker compose -f deploy/docker-compose.yml up --build
```

Postgres init mounts `packages/db/migrations/0001_init.sql` on first boot.
