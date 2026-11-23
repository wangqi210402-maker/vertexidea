-- Upstream cost cards for catalog models. Fen, not selling points.
-- 1 fen = ¥0.01. Applied by deploy -Migrations, not the drizzle journal.

CREATE TABLE IF NOT EXISTS model_costs (
  model_id text PRIMARY KEY REFERENCES provider_models (id) ON DELETE CASCADE,
  bill_unit varchar(32) NOT NULL DEFAULT 'per_call',
  cost_fen integer NOT NULL DEFAULT 0,
  tiers_json jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT model_costs_cost_fen_chk CHECK (cost_fen >= 0)
);
