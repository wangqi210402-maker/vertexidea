-- Append-only execution timeline for admin job detail.
CREATE TABLE IF NOT EXISTS "job_timeline_events" (
  "id" text PRIMARY KEY NOT NULL,
  "job_id" text NOT NULL REFERENCES "jobs"("id") ON DELETE CASCADE,
  "seq" integer NOT NULL,
  "at" timestamptz NOT NULL DEFAULT now(),
  "step" varchar(64) NOT NULL,
  "phase" varchar(16) NOT NULL,
  "channel_id" varchar(64),
  "model_key" varchar(128),
  "message" text,
  "detail" jsonb,
  CONSTRAINT "job_timeline_events_job_seq_uq" UNIQUE ("job_id", "seq")
);

CREATE INDEX IF NOT EXISTS "job_timeline_events_job_seq_idx"
  ON "job_timeline_events" ("job_id", "seq");
