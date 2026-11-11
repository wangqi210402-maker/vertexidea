CREATE TABLE IF NOT EXISTS "mail_settings" (
  "id" text PRIMARY KEY,
  "host" varchar(255) NOT NULL,
  "port" integer NOT NULL,
  "secure" boolean NOT NULL DEFAULT true,
  "username" varchar(320) NOT NULL,
  "from_address" varchar(320) NOT NULL,
  "secret_ciphertext" text,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
