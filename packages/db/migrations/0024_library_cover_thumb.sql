-- Parent library covers: original + web preview (align products.cover_thumb_object_key).
ALTER TABLE library_models
  ADD COLUMN IF NOT EXISTS cover_thumb_object_key text;

ALTER TABLE library_garments
  ADD COLUMN IF NOT EXISTS cover_thumb_object_key text;

ALTER TABLE library_scenes
  ADD COLUMN IF NOT EXISTS cover_thumb_object_key text;
