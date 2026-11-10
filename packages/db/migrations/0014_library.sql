-- Project-private generation refs: models (person sets) + garments.
CREATE TABLE IF NOT EXISTS library_models (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  code varchar(32),
  name varchar(256) NOT NULL,
  notes text,
  hair varchar(128),
  vibe varchar(128),
  suitable varchar(256),
  cover_object_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS library_models_org_project_code_uidx
  ON library_models (org_id, project_id, code)
  WHERE code IS NOT NULL;

CREATE INDEX IF NOT EXISTS library_models_org_project_idx
  ON library_models (org_id, project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS library_model_slots (
  id text PRIMARY KEY,
  model_id text NOT NULL REFERENCES library_models(id) ON DELETE CASCADE,
  org_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  role varchar(16) NOT NULL,
  object_key text NOT NULL,
  thumb_object_key text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS library_model_slots_model_role_uidx
  ON library_model_slots (model_id, role)
  WHERE role IN ('identity', 'fullbody');

CREATE INDEX IF NOT EXISTS library_model_slots_model_idx
  ON library_model_slots (model_id, sort_order);

CREATE INDEX IF NOT EXISTS library_model_slots_org_project_idx
  ON library_model_slots (org_id, project_id);

CREATE TABLE IF NOT EXISTS library_garments (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  name varchar(256) NOT NULL,
  notes text,
  color varchar(64),
  style varchar(128),
  hem_note varchar(256),
  cover_object_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS library_garments_org_project_idx
  ON library_garments (org_id, project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS library_garment_media (
  id text PRIMARY KEY,
  garment_id text NOT NULL REFERENCES library_garments(id) ON DELETE CASCADE,
  org_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  role varchar(16) NOT NULL,
  object_key text NOT NULL,
  thumb_object_key text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS library_garment_media_primary_uidx
  ON library_garment_media (garment_id)
  WHERE role = 'primary';

CREATE INDEX IF NOT EXISTS library_garment_media_garment_idx
  ON library_garment_media (garment_id, sort_order);

CREATE INDEX IF NOT EXISTS library_garment_media_org_project_idx
  ON library_garment_media (org_id, project_id);
