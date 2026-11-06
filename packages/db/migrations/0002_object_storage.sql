-- Object storage keys for assets and job outputs (bytes live in MinIO/S3).
ALTER TABLE assets ADD COLUMN IF NOT EXISTS object_key text;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS bucket text;

ALTER TABLE job_outputs ADD COLUMN IF NOT EXISTS object_key text;
ALTER TABLE job_outputs ADD COLUMN IF NOT EXISTS bucket text;
