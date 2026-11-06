# `@vertexidea/db`

Drizzle ORM schema and SQL migrations for Vertexidea Postgres authority.

## Tables

organizations, projects, users, memberships, sessions, wallets, points_ledger,
jobs, job_outputs, products, assets, templates, resource_shares, notifications,
idempotency_records, audit_events, outbox_events.

## Commands

```bash
# generate (from schema)
pnpm --filter @vertexidea/db generate

# apply SQL directly
psql "$DATABASE_URL" -f packages/db/migrations/0001_init.sql
psql "$DATABASE_URL" -f packages/db/migrations/0002_object_storage.sql
psql "$DATABASE_URL" -f packages/db/migrations/0003_provider_channels.sql
```
