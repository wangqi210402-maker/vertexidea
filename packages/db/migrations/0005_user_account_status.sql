-- Admin account status for suspend / restore
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS account_status varchar(32) NOT NULL DEFAULT 'active';

CREATE INDEX IF NOT EXISTS users_account_status_idx ON users (account_status);
