import { pgTable, text, timestamp, varchar } from 'drizzle-orm/pg-core'

/** Singleton SMS delivery mode. Row id is always `default`. */
export const smsSettings = pgTable('sms_settings', {
  id: text('id').primaryKey(),
  /** `aliyun` (重庆顶点), `pnvs` (temporary gifted SMS auth), or `stub`. */
  mode: varchar('mode', { length: 16 }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

export type SmsSettingsRow = typeof smsSettings.$inferSelect
