-- Product brand/category + multi-asset shots (shore product library parity).
ALTER TABLE products
  ADD COLUMN IF NOT EXISTS category varchar(128) NOT NULL DEFAULT '';

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS cover_object_key text;

CREATE TABLE IF NOT EXISTS product_assets (
  id text PRIMARY KEY,
  product_id text NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  org_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  object_key text NOT NULL,
  label varchar(256) NOT NULL,
  angle varchar(32),
  is_primary boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS product_assets_product_idx
  ON product_assets (product_id, sort_order);

CREATE INDEX IF NOT EXISTS product_assets_org_project_idx
  ON product_assets (org_id, project_id);

CREATE INDEX IF NOT EXISTS products_org_project_category_idx
  ON products (org_id, project_id, category);
