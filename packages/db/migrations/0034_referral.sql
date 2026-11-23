-- Direct invite codes, agent promotion, and a withdrawable invite-point book.
-- Invite points stay out of the generation balance. 100 invite points = 1 yuan.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS invite_code varchar(16);

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS invited_by_user_id text;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS referral_rate_percent integer;

ALTER TABLE wallets
  ADD COLUMN IF NOT EXISTS admin_granted_balance integer NOT NULL DEFAULT 0;

ALTER TABLE wallets
  ADD COLUMN IF NOT EXISTS invite_points_balance integer NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION vertex_invite_code() RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  alphabet text := '23456789abcdefghjkmnpqrstuvwxyz';
  result text := '';
  i integer;
BEGIN
  FOR i IN 1..8 LOOP
    result := result || substr(alphabet, 1 + floor(random() * length(alphabet))::integer, 1);
  END LOOP;
  RETURN result;
END;
$$;

DO $$
DECLARE
  account record;
  code text;
  tries integer;
BEGIN
  FOR account IN SELECT id FROM users WHERE invite_code IS NULL LOOP
    tries := 0;
    LOOP
      code := vertex_invite_code();
      tries := tries + 1;
      EXIT WHEN NOT EXISTS (SELECT 1 FROM users WHERE invite_code = code);
      IF tries > 20 THEN
        RAISE EXCEPTION 'invite code collision for %', account.id;
      END IF;
    END LOOP;
    UPDATE users SET invite_code = code WHERE id = account.id;
  END LOOP;
END $$;

ALTER TABLE users
  ALTER COLUMN invite_code SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS users_invite_code_uidx ON users (invite_code);

CREATE INDEX IF NOT EXISTS users_invited_by_idx ON users (invited_by_user_id);

DO $$ BEGIN
  ALTER TABLE users
    ADD CONSTRAINT users_invited_by_user_id_fkey
    FOREIGN KEY (invited_by_user_id) REFERENCES users (id) ON DELETE RESTRICT;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE users
    ADD CONSTRAINT users_referral_rate_percent_chk
    CHECK (
      referral_rate_percent IS NULL
      OR (referral_rate_percent >= 0 AND referral_rate_percent <= 100)
    );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Replay generation ledger: admin grants enter the excluded pool, later
-- spends consume that pool first, and the result cannot exceed the balance.
DO $$
DECLARE
  wallet record;
  entry record;
  gifted integer;
BEGIN
  FOR wallet IN SELECT org_id, points_balance FROM wallets LOOP
    gifted := 0;
    FOR entry IN
      SELECT delta, category
      FROM points_ledger
      WHERE org_id = wallet.org_id
      ORDER BY created_at ASC, id ASC
    LOOP
      IF entry.category = '运营调整' AND entry.delta > 0 THEN
        gifted := gifted + entry.delta;
      ELSIF entry.delta < 0 THEN
        gifted := GREATEST(0, gifted + entry.delta);
      END IF;
    END LOOP;
    IF gifted > wallet.points_balance THEN
      gifted := wallet.points_balance;
    END IF;
    IF gifted < 0 THEN
      gifted := 0;
    END IF;
    UPDATE wallets
      SET admin_granted_balance = gifted
      WHERE org_id = wallet.org_id;
  END LOOP;
END $$;

DO $$ BEGIN
  ALTER TABLE wallets
    ADD CONSTRAINT wallets_admin_granted_balance_chk
    CHECK (
      admin_granted_balance >= 0
      AND admin_granted_balance <= points_balance
    );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE wallets
    ADD CONSTRAINT wallets_invite_points_balance_chk
    CHECK (invite_points_balance >= 0);
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS referral_settings (
  id text PRIMARY KEY,
  rate_percent integer NOT NULL DEFAULT 10,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT referral_settings_rate_percent_chk
    CHECK (rate_percent >= 0 AND rate_percent <= 100)
);

INSERT INTO referral_settings (id, rate_percent)
VALUES ('default', 10)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS invite_points_ledger (
  id text PRIMARY KEY,
  org_id text NOT NULL REFERENCES organizations (id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  delta integer NOT NULL,
  balance_after integer NOT NULL,
  category varchar(64) NOT NULL,
  spender_user_id text REFERENCES users (id) ON DELETE RESTRICT,
  spent_points integer NOT NULL,
  gift_points integer NOT NULL,
  source_ledger_id text UNIQUE REFERENCES points_ledger (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT invite_points_ledger_delta_chk CHECK (delta <> 0),
  CONSTRAINT invite_points_ledger_balance_chk CHECK (balance_after >= 0),
  CONSTRAINT invite_points_ledger_spent_chk CHECK (spent_points >= 0),
  CONSTRAINT invite_points_ledger_gift_chk CHECK (gift_points >= 0),
  CONSTRAINT invite_points_ledger_gift_row_chk CHECK (
    category <> '邀请赠送'
    OR (
      delta > 0
      AND gift_points = delta
      AND spent_points > 0
      AND source_ledger_id IS NOT NULL
      AND spender_user_id IS NOT NULL
    )
  )
);

CREATE INDEX IF NOT EXISTS invite_points_ledger_user_created_idx
  ON invite_points_ledger (user_id, created_at DESC);
