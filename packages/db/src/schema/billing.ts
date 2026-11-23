import { sql } from 'drizzle-orm'
import {
  pgTable,
  text,
  timestamp,
  integer,
  varchar,
  index,
  check,
} from 'drizzle-orm/pg-core'
import { organizations } from './organizations.js'
import { users } from './users.js'

export const wallets = pgTable(
  'wallets',
  {
    orgId: text('org_id')
      .primaryKey()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    pointsBalance: integer('points_balance').notNull().default(0),
    /**
     * Generation points that came from an admin grant.
     * Spends consume this pool first, and that portion pays no invite reward.
     */
    adminGrantedBalance: integer('admin_granted_balance').notNull().default(0),
    /** Withdrawable invite points. Not spendable on generation. */
    invitePointsBalance: integer('invite_points_balance').notNull().default(0),
    /** Optimistic lock version for concurrent debit/credit. */
    version: integer('version').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      'wallets_admin_granted_balance_chk',
      sql`${t.adminGrantedBalance} >= 0 and ${t.adminGrantedBalance} <= ${t.pointsBalance}`,
    ),
    check(
      'wallets_invite_points_balance_chk',
      sql`${t.invitePointsBalance} >= 0`,
    ),
  ],
)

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

export const rechargeOrders = pgTable(
  'recharge_orders',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    channel: varchar('channel', { length: 16 }).notNull(),
    amountFen: integer('amount_fen').notNull(),
    points: integer('points').notNull(),
    status: varchar('status', { length: 16 }).notNull(),
    codeUrl: text('code_url'),
    providerTradeNo: text('provider_trade_no'),
    failureReason: text('failure_reason'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('recharge_orders_org_created_idx').on(t.orgId, t.createdAt),
  ],
)

export type Wallet = typeof wallets.$inferSelect
export type NewWallet = typeof wallets.$inferInsert
export type PointsLedgerRow = typeof pointsLedger.$inferSelect
export type NewPointsLedgerRow = typeof pointsLedger.$inferInsert
export type RechargeOrderRow = typeof rechargeOrders.$inferSelect
export type NewRechargeOrderRow = typeof rechargeOrders.$inferInsert
