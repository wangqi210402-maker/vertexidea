import {
  pgTable,
  text,
  timestamp,
  integer,
  varchar,
} from 'drizzle-orm/pg-core'

export const organizations = pgTable('organizations', {
  id: text('id').primaryKey(),
  name: varchar('name', { length: 256 }).notNull(),
  planName: varchar('plan_name', { length: 128 }).notNull().default('体验版'),
  planExpiresAt: timestamp('plan_expires_at', { withTimezone: true }),
  concurrencyImage: integer('concurrency_image').notNull().default(4),
  concurrencyVideo: integer('concurrency_video').notNull().default(2),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

export type Organization = typeof organizations.$inferSelect
export type NewOrganization = typeof organizations.$inferInsert
