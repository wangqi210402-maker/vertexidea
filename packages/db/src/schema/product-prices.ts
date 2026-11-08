import {
  boolean,
  integer,
  pgTable,
  text,
  timestamp,
  varchar,
} from 'drizzle-orm/pg-core'

/**
 * User-facing per-call prices for Vertex product workflows (顶点创想).
 * Distinct from channel `model_prices` (upstream ops / catalog).
 */
export const productPrices = pgTable('product_prices', {
  code: text('code').primaryKey(),
  category: varchar('category', { length: 64 }).notNull(),
  name: text('name').notNull(),
  points: integer('points').notNull().default(0),
  billUnit: varchar('bill_unit', { length: 32 }).notNull().default('per_call'),
  enabled: boolean('enabled').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

export type ProductPrice = typeof productPrices.$inferSelect
