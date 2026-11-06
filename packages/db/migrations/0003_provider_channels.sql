-- Upstream channel catalog + per-call model pricing.

CREATE TABLE IF NOT EXISTS provider_channels (
  id text PRIMARY KEY,
  title varchar(128) NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  base_url text NOT NULL,
  secret_ciphertext text,
  settings_json jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS provider_models (
  id text PRIMARY KEY,
  channel_id text NOT NULL REFERENCES provider_channels (id) ON DELETE CASCADE,
  modality varchar(32) NOT NULL,
  model_key varchar(256) NOT NULL,
  label varchar(256) NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  capabilities_json jsonb DEFAULT '{}'::jsonb,
  sort integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS provider_models_channel_idx
  ON provider_models (channel_id);
CREATE INDEX IF NOT EXISTS provider_models_modality_idx
  ON provider_models (channel_id, modality);
CREATE UNIQUE INDEX IF NOT EXISTS provider_models_channel_key_uidx
  ON provider_models (channel_id, model_key);

CREATE TABLE IF NOT EXISTS model_prices (
  model_id text PRIMARY KEY REFERENCES provider_models (id) ON DELETE CASCADE,
  bill_unit varchar(32) NOT NULL DEFAULT 'per_call',
  points integer NOT NULL DEFAULT 0,
  note text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
