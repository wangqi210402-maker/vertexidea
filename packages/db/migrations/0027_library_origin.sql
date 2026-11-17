-- Library model provenance: system (builtin M1–M5) vs user (created in the library).
ALTER TABLE library_models
  ADD COLUMN IF NOT EXISTS origin varchar(16) NOT NULL DEFAULT 'user';

UPDATE library_models
  SET origin = 'system'
  WHERE id LIKE 'lbm_builtin_%'
    AND origin <> 'system';
