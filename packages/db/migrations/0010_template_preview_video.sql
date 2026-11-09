-- Hover progressive preview URL for video templates (stable / cacheable path).
ALTER TABLE templates
  ADD COLUMN IF NOT EXISTS preview_video_url text;
