-- Remembered Simplified Chinese for a repeated job-failure string.
CREATE TABLE IF NOT EXISTS error_translations (
  source_hash varchar(64) PRIMARY KEY,
  source_text text NOT NULL,
  zh_text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
