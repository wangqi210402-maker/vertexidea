CREATE TABLE IF NOT EXISTS "recharge_orders" (
  "id" text PRIMARY KEY,
  "org_id" text NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "channel" varchar(16) NOT NULL,
  "amount_fen" integer NOT NULL,
  "points" integer NOT NULL,
  "status" varchar(16) NOT NULL,
  "code_url" text,
  "provider_trade_no" text,
  "failure_reason" text,
  "expires_at" timestamptz NOT NULL,
  "paid_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "recharge_orders_org_created_idx"
  ON "recharge_orders" ("org_id", "created_at");

CREATE UNIQUE INDEX IF NOT EXISTS "recharge_orders_one_open_idx"
  ON "recharge_orders" ("org_id")
  WHERE "status" IN ('pending', 'scanned');

CREATE INDEX IF NOT EXISTS "recharge_orders_open_expiry_idx"
  ON "recharge_orders" ("expires_at")
  WHERE "status" IN ('pending', 'scanned');
