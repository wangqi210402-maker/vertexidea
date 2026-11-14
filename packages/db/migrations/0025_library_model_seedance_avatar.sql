-- Seedance private-avatar fields on model library slots (模特人像库复用).
ALTER TABLE library_model_slots
  ADD COLUMN IF NOT EXISTS seedance_asset_id text,
  ADD COLUMN IF NOT EXISTS seedance_asset_url text,
  ADD COLUMN IF NOT EXISTS seedance_asset_status varchar(32),
  ADD COLUMN IF NOT EXISTS seedance_synced_at timestamptz;
