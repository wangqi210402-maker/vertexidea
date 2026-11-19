-- Result-file egress is independent of the channel-origin proxy.
-- Existing channels start direct so result downloads do not reuse outbound.

ALTER TABLE provider_channels
  ADD COLUMN IF NOT EXISTS inbound_proxy_id text
    REFERENCES egress_proxies (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS provider_channels_inbound_proxy_idx
  ON provider_channels (inbound_proxy_id);
