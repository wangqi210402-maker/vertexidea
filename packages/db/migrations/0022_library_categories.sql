-- Per-kind library categories (model | garment | scene), optional on assets.
CREATE TABLE IF NOT EXISTS library_categories (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  kind varchar(16) NOT NULL,
  name varchar(128) NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT library_categories_kind_chk
    CHECK (kind IN ('model', 'garment', 'scene'))
);

CREATE UNIQUE INDEX IF NOT EXISTS library_categories_org_project_kind_name_uidx
  ON library_categories (org_id, project_id, kind, name);

CREATE INDEX IF NOT EXISTS library_categories_org_project_kind_idx
  ON library_categories (org_id, project_id, kind, sort_order);

ALTER TABLE library_models
  ADD COLUMN IF NOT EXISTS category_id text
  REFERENCES library_categories(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS library_models_org_project_category_idx
  ON library_models (org_id, project_id, category_id);

ALTER TABLE library_garments
  ADD COLUMN IF NOT EXISTS category_id text
  REFERENCES library_categories(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS library_garments_org_project_category_idx
  ON library_garments (org_id, project_id, category_id);

ALTER TABLE library_scenes
  ADD COLUMN IF NOT EXISTS category_id text
  REFERENCES library_categories(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS library_scenes_org_project_category_idx
  ON library_scenes (org_id, project_id, category_id);
