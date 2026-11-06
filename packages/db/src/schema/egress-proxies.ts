import { pgTable, text, timestamp, varchar, boolean } from 'drizzle-orm/pg-core'

/** Outbound HTTP(S) proxy profiles — server-side only. */
export const egressProxies = pgTable('egress_proxies', {
  id: text('id').primaryKey(),
  title: varchar('title', { length: 128 }).notNull(),
  proxyUrl: text('proxy_url').notNull(),
  enabled: boolean('enabled').notNull().default(true),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

export type EgressProxy = typeof egressProxies.$inferSelect
