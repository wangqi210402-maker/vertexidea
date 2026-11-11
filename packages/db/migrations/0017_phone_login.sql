ALTER TABLE users ALTER COLUMN email DROP NOT NULL;

DROP INDEX IF EXISTS users_email_uidx;
CREATE UNIQUE INDEX users_email_uidx ON users (email) WHERE email IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS users_phone_e164_uidx
  ON users (phone_e164)
  WHERE phone_e164 IS NOT NULL;
