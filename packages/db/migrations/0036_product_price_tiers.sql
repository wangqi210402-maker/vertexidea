-- Vertex product selling prices split by the resolutions each composer offers.
-- Null tiers_json keeps the existing flat `points` for every resolution.

ALTER TABLE product_prices
  ADD COLUMN IF NOT EXISTS tiers_json jsonb;
