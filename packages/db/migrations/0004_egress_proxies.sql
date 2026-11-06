-- Outbound egress proxy profiles + per-channel binding.

CREATE TABLE IF NOT EXISTS egress_proxies (
  id text PRIMARY KEY,
  title varchar(128) NOT NULL,
  proxy_url text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE provider_channels
  ADD COLUMN IF NOT EXISTS proxy_id text
    REFERENCES egress_proxies (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS provider_channels_proxy_idx
  ON provider_channels (proxy_id);
