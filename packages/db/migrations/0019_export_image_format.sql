-- Per-account preferred image export format (jobs download).
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS export_image_format varchar(8) NOT NULL DEFAULT 'jpg';
