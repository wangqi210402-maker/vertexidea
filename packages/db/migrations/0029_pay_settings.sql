CREATE TABLE IF NOT EXISTS "pay_settings" (
  "id" text PRIMARY KEY,
  "notify_base" varchar(512) NOT NULL DEFAULT '',
  "alipay_app_id" varchar(64) NOT NULL DEFAULT '',
  "alipay_gateway" varchar(512) NOT NULL DEFAULT '',
  "alipay_private_ciphertext" text,
  "alipay_public_ciphertext" text,
  "wechat_app_id" varchar(64) NOT NULL DEFAULT '',
  "wechat_mch_id" varchar(32) NOT NULL DEFAULT '',
  "wechat_mch_serial" varchar(128) NOT NULL DEFAULT '',
  "wechat_private_ciphertext" text,
  "wechat_platform_serial" varchar(128) NOT NULL DEFAULT '',
  "wechat_platform_ciphertext" text,
  "wechat_api_v3_ciphertext" text,
  "wechat_api_base" varchar(512) NOT NULL DEFAULT '',
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
