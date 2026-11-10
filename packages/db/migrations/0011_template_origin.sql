-- Template provenance: system (seed) vs user (POST /templates).
ALTER TABLE templates
  ADD COLUMN IF NOT EXISTS origin varchar(16) NOT NULL DEFAULT 'user';
