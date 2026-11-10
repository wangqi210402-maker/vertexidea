-- Web preview siblings (.thumb.webp) for grids; originals stay for lightbox / jobs.
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "cover_thumb_object_key" text;
ALTER TABLE "product_assets" ADD COLUMN IF NOT EXISTS "thumb_object_key" text;
ALTER TABLE "assets" ADD COLUMN IF NOT EXISTS "thumb_object_key" text;
ALTER TABLE "job_outputs" ADD COLUMN IF NOT EXISTS "thumb_object_key" text;
