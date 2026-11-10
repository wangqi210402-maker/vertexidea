-- Batch parent + unit children for matrix submits (product-set, etc.).
ALTER TABLE "jobs" ADD COLUMN IF NOT EXISTS "role" varchar(16) NOT NULL DEFAULT 'unit';
ALTER TABLE "jobs" ADD COLUMN IF NOT EXISTS "parent_id" text;
ALTER TABLE "jobs" ADD COLUMN IF NOT EXISTS "unit_index" integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'jobs_parent_id_jobs_id_fk'
  ) THEN
    ALTER TABLE "jobs"
      ADD CONSTRAINT "jobs_parent_id_jobs_id_fk"
      FOREIGN KEY ("parent_id") REFERENCES "jobs"("id") ON DELETE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "jobs_org_project_parent_created_idx"
  ON "jobs" ("org_id", "project_id", "parent_id", "created_at");
CREATE INDEX IF NOT EXISTS "jobs_parent_unit_index_idx"
  ON "jobs" ("parent_id", "unit_index");
