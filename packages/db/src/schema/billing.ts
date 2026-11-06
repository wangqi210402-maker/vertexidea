import {
  pgTable,
  text,
  timestamp,
  integer,
  varchar,
  index,
} from 'drizzle-orm/pg-core'
import { organizations } from './organizations.js'
import { users } from './users.js'

export const wallets = pgTable('wallets', {
  orgId: text('org_id')
    .primaryKey()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  pointsBalance: integer('points_balance').notNull().default(0),
  /** Optimistic lock version for concurrent debit/credit. */
  version: integer('version').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

export const pointsLedger = pgTable(
  'points_ledger',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    delta: integer('delta').notNull(),
    balanceAfter: integer('balance_after').notNull(),
    category: varchar('category', { length: 64 }).notNull(),
    reason: text('reason').notNull(),
    jobId: text('job_id'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('points_ledger_org_created_idx').on(t.orgId, t.createdAt),
    index('points_ledger_user_created_idx').on(t.userId, t.createdAt),
  ],
)

export type Wallet = typeof wallets.$inferSelect
export type NewWallet = typeof wallets.$inferInsert
export type PointsLedgerRow = typeof pointsLedger.$inferSelect
export type NewPointsLedgerRow = typeof pointsLedger.$inferInsert
