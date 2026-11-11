import { pgTable, text, timestamp, integer, varchar, boolean } from 'drizzle-orm/pg-core'

/** Singleton SMTP profile. Row id is always `default`. */
export const mailSettings = pgTable('mail_settings', {
  id: text('id').primaryKey(),
  host: varchar('host', { length: 255 }).notNull(),
  port: integer('port').notNull(),
  secure: boolean('secure').notNull().default(true),
  username: varchar('username', { length: 320 }).notNull(),
  fromAddress: varchar('from_address', { length: 320 }).notNull(),
  secretCiphertext: text('secret_ciphertext'),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

export type MailSettingsRow = typeof mailSettings.$inferSelect
export type NewMailSettingsRow = typeof mailSettings.$inferInsert
