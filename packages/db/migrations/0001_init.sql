-- Vertexidea v0.1.0 API foundation — initial schema
-- Apply with: psql $DATABASE_URL -f migrations/0001_init.sql
-- or drizzle-kit migrate

CREATE TABLE IF NOT EXISTS organizations (
  id text PRIMARY KEY,
  name varchar(256) NOT NULL,
  plan_name varchar(128) NOT NULL DEFAULT '体验版',
  plan_expires_at timestamptz,
  concurrency_image integer NOT NULL DEFAULT 4,
  concurrency_video integer NOT NULL DEFAULT 2,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS projects (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name varchar(256) NOT NULL,
  slug varchar(128) NOT NULL,
  status varchar(32) NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS projects_org_slug_uidx ON projects (org_id, slug);

CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY,
  email varchar(320) NOT NULL,
  password_hash text NOT NULL,
  display_name varchar(256) NOT NULL,
  avatar_url text,
  phone_e164 varchar(32),
  phone_masked varchar(32),
  phone_bound boolean NOT NULL DEFAULT false,
  role_global varchar(32) NOT NULL DEFAULT 'user',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_uidx ON users (email);

CREATE TABLE IF NOT EXISTS memberships (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id text REFERENCES projects(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role varchar(32) NOT NULL DEFAULT 'member',
  status varchar(32) NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS memberships_scope_uidx ON memberships (org_id, project_id, user_id);
CREATE INDEX IF NOT EXISTS memberships_user_idx ON memberships (user_id);

CREATE TABLE IF NOT EXISTS sessions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_token_hash_idx ON sessions (token_hash);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id);

CREATE TABLE IF NOT EXISTS wallets (
  org_id text PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
  points_balance integer NOT NULL DEFAULT 0,
  version integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT wallets_points_balance_nonneg CHECK (points_balance >= 0)
);

CREATE TABLE IF NOT EXISTS points_ledger (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  delta integer NOT NULL,
  balance_after integer NOT NULL,
  category varchar(64) NOT NULL,
  reason text NOT NULL,
  job_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS points_ledger_org_created_idx ON points_ledger (org_id, created_at);
CREATE INDEX IF NOT EXISTS points_ledger_user_created_idx ON points_ledger (user_id, created_at);

CREATE TABLE IF NOT EXISTS jobs (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  module varchar(64) NOT NULL,
  feature varchar(128) NOT NULL,
  status varchar(32) NOT NULL DEFAULT 'queued',
  progress integer NOT NULL DEFAULT 0,
  cost_points integer NOT NULL DEFAULT 0,
  input jsonb NOT NULL DEFAULT '{}'::jsonb,
  error_message text,
  provider_key varchar(64),
  provider_ref varchar(256),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS jobs_org_project_status_created_idx
  ON jobs (org_id, project_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS jobs_user_created_idx ON jobs (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS job_outputs (
  id text PRIMARY KEY,
  job_id text NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  kind varchar(32) NOT NULL,
  url text,
  mime_type varchar(128),
  width integer,
  height integer,
  duration_ms integer,
  meta jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS job_outputs_job_idx ON job_outputs (job_id);

CREATE TABLE IF NOT EXISTS products (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  name varchar(256) NOT NULL,
  sku varchar(128),
  status varchar(32) NOT NULL DEFAULT 'draft',
  cover_asset_id text,
  cover_url text,
  tags text[] NOT NULL DEFAULT '{}',
  visibility varchar(32) NOT NULL DEFAULT 'project',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS products_org_project_idx ON products (org_id, project_id);
CREATE INDEX IF NOT EXISTS products_tags_gin_idx ON products USING gin (tags);

CREATE TABLE IF NOT EXISTS assets (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  name varchar(256) NOT NULL,
  kind varchar(32) NOT NULL,
  mime_type varchar(128) NOT NULL,
  size_bytes bigint NOT NULL DEFAULT 0,
  url text NOT NULL,
  sku varchar(128),
  width integer,
  height integer,
  duration_ms integer,
  tags text[] NOT NULL DEFAULT '{}',
  visibility varchar(32) NOT NULL DEFAULT 'project',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assets_org_project_idx ON assets (org_id, project_id);
CREATE INDEX IF NOT EXISTS assets_tags_gin_idx ON assets USING gin (tags);

CREATE TABLE IF NOT EXISTS templates (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  title varchar(256) NOT NULL,
  kind varchar(32) NOT NULL,
  module_id varchar(64) NOT NULL,
  feature_id varchar(128),
  thumb_url text,
  tags text[] NOT NULL DEFAULT '{}',
  visibility varchar(32) NOT NULL DEFAULT 'project',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS templates_org_project_idx ON templates (org_id, project_id);
CREATE INDEX IF NOT EXISTS templates_tags_gin_idx ON templates USING gin (tags);

CREATE TABLE IF NOT EXISTS resource_shares (
  id text PRIMARY KEY,
  resource_type varchar(32) NOT NULL,
  resource_id text NOT NULL,
  from_project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  to_project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  mode varchar(32) NOT NULL DEFAULT 'read',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS resource_shares_to_project_idx ON resource_shares (to_project_id);
CREATE INDEX IF NOT EXISTS resource_shares_resource_idx ON resource_shares (resource_type, resource_id);

CREATE TABLE IF NOT EXISTS notifications (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind varchar(32) NOT NULL,
  title varchar(512) NOT NULL,
  body text NOT NULL,
  read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  href text,
  job_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_user_created_idx ON notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notifications_user_unread_idx ON notifications (user_id, read);

CREATE TABLE IF NOT EXISTS idempotency_records (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  route varchar(256) NOT NULL,
  key varchar(256) NOT NULL,
  status integer NOT NULL,
  body jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idempotency_user_route_key_uidx
  ON idempotency_records (user_id, route, key);

CREATE TABLE IF NOT EXISTS audit_events (
  id text PRIMARY KEY,
  actor_id text REFERENCES users(id) ON DELETE SET NULL,
  org_id text REFERENCES organizations(id) ON DELETE SET NULL,
  action varchar(128) NOT NULL,
  target varchar(256),
  payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_events_org_created_idx ON audit_events (org_id, created_at);
CREATE INDEX IF NOT EXISTS audit_events_actor_created_idx ON audit_events (actor_id, created_at);

CREATE TABLE IF NOT EXISTS outbox_events (
  id text PRIMARY KEY,
  aggregate_type varchar(64) NOT NULL,
  aggregate_id text NOT NULL,
  event_type varchar(128) NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz
);
CREATE INDEX IF NOT EXISTS outbox_unpublished_idx ON outbox_events (published_at, created_at);
CREATE INDEX IF NOT EXISTS outbox_aggregate_idx ON outbox_events (aggregate_type, aggregate_id);

-- drizzle migrations journal stub
CREATE TABLE IF NOT EXISTS __drizzle_migrations (
  id serial PRIMARY KEY,
  hash text NOT NULL,
  created_at bigint
);
