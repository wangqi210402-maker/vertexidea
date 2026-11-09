-- Managed product brand vocabulary (shore CategoryRecord parity; persisted).
CREATE TABLE IF NOT EXISTS product_categories (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name varchar(128) NOT NULL,
  built_in boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS product_categories_org_project_name_uidx
  ON product_categories (org_id, project_id, name);

CREATE INDEX IF NOT EXISTS product_categories_org_project_idx
  ON product_categories (org_id, project_id, sort_order);
