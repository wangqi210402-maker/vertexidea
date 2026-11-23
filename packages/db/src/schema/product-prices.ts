import {
  boolean,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  varchar,
} from 'drizzle-orm/pg-core'

/**
 * User-facing prices for Vertex product workflows (顶点创想).
 * `points` is the default resolution. `tiers_json` maps each composer
 * resolution to the per-task price. Null tiers means `points` applies to all.
 * Distinct from channel `model_prices` (upstream ops / catalog).
 */
export const productPrices = pgTable('product_prices', {
  code: text('code').primaryKey(),
  category: varchar('category', { length: 64 }).notNull(),
  name: text('name').notNull(),
  points: integer('points').notNull().default(0),
  tiersJson: jsonb('tiers_json').$type<Record<string, number> | null>(),
  billUnit: varchar('bill_unit', { length: 32 }).notNull().default('per_call'),
  enabled: boolean('enabled').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

export type ProductPrice = typeof productPrices.$inferSelect
