-- Folders for the detail-image library. Deleting a folder leaves its templates uncategorized.

CREATE TABLE IF NOT EXISTS detail_template_categories (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  project_id text NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  name varchar(32) NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS detail_template_categories_name_uidx
  ON detail_template_categories (org_id, project_id, name);

CREATE INDEX IF NOT EXISTS detail_template_categories_org_project_idx
  ON detail_template_categories (org_id, project_id, sort_order);

ALTER TABLE detail_templates
  ADD COLUMN IF NOT EXISTS category_id text REFERENCES detail_template_categories (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS detail_templates_category_idx
  ON detail_templates (org_id, project_id, category_id, updated_at);
