-- An account must keep at least one login identifier.

ALTER TABLE users
  ADD CONSTRAINT users_login_id_chk
  CHECK (email IS NOT NULL OR phone_e164 IS NOT NULL);
