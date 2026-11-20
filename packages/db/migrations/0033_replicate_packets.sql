-- Product replica packets. Image bytes stay in OSS; rows keep keys and copy.

CREATE TABLE IF NOT EXISTS replica_packets (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  project_id text NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  name varchar(256) NOT NULL,
  state varchar(32) NOT NULL DEFAULT 'imported',
  seller_text text NOT NULL DEFAULT '',
  shop_url text,
  fields jsonb NOT NULL DEFAULT '{}'::jsonb,
  spec jsonb NOT NULL DEFAULT '{}'::jsonb,
  product_id text REFERENCES products (id) ON DELETE SET NULL,
  product_photo_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
  param_image boolean NOT NULL DEFAULT false,
  template jsonb,
  copies jsonb NOT NULL DEFAULT '[]'::jsonb,
  image_text jsonb NOT NULL DEFAULT '[]'::jsonb,
  image_text_undo jsonb NOT NULL DEFAULT '[]'::jsonb,
  detail_undo jsonb NOT NULL DEFAULT '[]'::jsonb,
  export jsonb,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS replica_packets_org_project_idx
  ON replica_packets (org_id, project_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS replica_packet_files (
  id text PRIMARY KEY,
  packet_id text NOT NULL REFERENCES replica_packets (id) ON DELETE CASCADE,
  org_id text NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  project_id text NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  relative_path text NOT NULL,
  kind varchar(16) NOT NULL,
  role varchar(32) NOT NULL DEFAULT 'other',
  object_key text,
  text_body text,
  regenerate boolean NOT NULL DEFAULT false,
  approved boolean NOT NULL DEFAULT false,
  sort_index integer NOT NULL DEFAULT 0,
  job_id text REFERENCES jobs (id) ON DELETE SET NULL,
  previous_job_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS replica_packet_files_path_uidx
  ON replica_packet_files (packet_id, relative_path);

CREATE INDEX IF NOT EXISTS replica_packet_files_packet_idx
  ON replica_packet_files (packet_id, sort_index);

CREATE INDEX IF NOT EXISTS replica_packet_files_job_idx
  ON replica_packet_files (job_id);
