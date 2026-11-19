-- Per-account imagegen shortcut order (four feature ids). Null uses the product default.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS imagegen_shortcut_ids text;
