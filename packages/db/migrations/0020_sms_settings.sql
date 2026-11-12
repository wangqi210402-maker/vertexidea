CREATE TABLE IF NOT EXISTS "sms_settings" (
  "id" text PRIMARY KEY,
  "mode" varchar(16) NOT NULL,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

INSERT INTO "sms_settings" ("id", "mode")
VALUES ('default', 'pnvs')
ON CONFLICT ("id") DO NOTHING;
