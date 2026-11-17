import { pgTable, text, timestamp, varchar } from 'drizzle-orm/pg-core'

/** Singleton Alipay / WeChat merchant profile. Row id is always `default`. */
export const paySettings = pgTable('pay_settings', {
  id: text('id').primaryKey(),
  notifyBase: varchar('notify_base', { length: 512 }).notNull().default(''),
  alipayAppId: varchar('alipay_app_id', { length: 64 }).notNull().default(''),
  alipayGateway: varchar('alipay_gateway', { length: 512 }).notNull().default(''),
  alipayPrivateCiphertext: text('alipay_private_ciphertext'),
  alipayPublicCiphertext: text('alipay_public_ciphertext'),
  wechatAppId: varchar('wechat_app_id', { length: 64 }).notNull().default(''),
  wechatMchId: varchar('wechat_mch_id', { length: 32 }).notNull().default(''),
  wechatMchSerial: varchar('wechat_mch_serial', { length: 128 }).notNull().default(''),
  wechatPrivateCiphertext: text('wechat_private_ciphertext'),
  wechatPlatformSerial: varchar('wechat_platform_serial', { length: 128 })
    .notNull()
    .default(''),
  wechatPlatformCiphertext: text('wechat_platform_ciphertext'),
  wechatApiV3Ciphertext: text('wechat_api_v3_ciphertext'),
  wechatApiBase: varchar('wechat_api_base', { length: 512 }).notNull().default(''),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export type PaySettingsRow = typeof paySettings.$inferSelect
