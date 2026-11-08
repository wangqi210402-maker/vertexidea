-- Vertex Imagine product per-call prices (user billing; not channel model_prices).
CREATE TABLE IF NOT EXISTS product_prices (
  code text PRIMARY KEY,
  category varchar(64) NOT NULL,
  name text NOT NULL,
  points integer NOT NULL DEFAULT 0,
  bill_unit varchar(32) NOT NULL DEFAULT 'per_call',
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS product_prices_category_idx
  ON product_prices (category);
