import { pgTable, text, timestamp, varchar } from 'drizzle-orm/pg-core'

/**
 * One Simplified Chinese rendering of a repeated failure string.
 * Keyed by the normalized source so the next job does not call a translator.
 */
export const errorTranslations = pgTable('error_translations', {
  sourceHash: varchar('source_hash', { length: 64 }).primaryKey(),
  sourceText: text('source_text').notNull(),
  zhText: text('zh_text').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})
