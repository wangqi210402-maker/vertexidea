-- Detail-image library. Copies live under the template prefix, not the source packet.

ALTER TABLE replica_packets
  ADD COLUMN IF NOT EXISTS origin varchar(16) NOT NULL DEFAULT 'packet',
  ADD COLUMN IF NOT EXISTS detail_template_id text;

CREATE INDEX IF NOT EXISTS replica_packets_origin_idx
  ON replica_packets (org_id, project_id, origin);

CREATE TABLE IF NOT EXISTS detail_templates (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  project_id text NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  name varchar(256) NOT NULL,
  source_packet_id text,
  cover_object_key text,
  image_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS detail_templates_org_project_idx
  ON detail_templates (org_id, project_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS detail_template_images (
  id text PRIMARY KEY,
  template_id text NOT NULL REFERENCES detail_templates (id) ON DELETE CASCADE,
  org_id text NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  project_id text NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  sort_index integer NOT NULL,
  file_name varchar(256) NOT NULL,
  object_key text NOT NULL,
  UNIQUE (template_id, sort_index)
);

CREATE INDEX IF NOT EXISTS detail_template_images_template_idx
  ON detail_template_images (template_id, sort_index);
