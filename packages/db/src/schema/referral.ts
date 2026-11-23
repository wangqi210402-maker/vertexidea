import { sql } from 'drizzle-orm'
import {
  pgTable,
  text,
  timestamp,
  integer,
  varchar,
  index,
  uniqueIndex,
  check,
} from 'drizzle-orm/pg-core'
import { organizations } from './organizations.js'
import { users } from './users.js'
import { pointsLedger } from './billing.js'

/** Singleton row id `default`. Rate is an integer percent, 0–100. */
export const referralSettings = pgTable(
  'referral_settings',
  {
    id: text('id').primaryKey(),
    ratePercent: integer('rate_percent').notNull().default(10),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      'referral_settings_rate_percent_chk',
      sql`${t.ratePercent} >= 0 and ${t.ratePercent} <= 100`,
    ),
  ],
)

/**
 * Withdrawable invite-point movements.
 * A gift row points at the generation debit that earned it.
 */
export const invitePointsLedger = pgTable(
  'invite_points_ledger',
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
    spenderUserId: text('spender_user_id').references(() => users.id, {
      onDelete: 'restrict',
    }),
    spentPoints: integer('spent_points').notNull(),
    giftPoints: integer('gift_points').notNull(),
    sourceLedgerId: text('source_ledger_id').references(() => pointsLedger.id, {
      onDelete: 'restrict',
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('invite_points_ledger_source_ledger_id_unique').on(
      t.sourceLedgerId,
    ),
    index('invite_points_ledger_user_created_idx').on(t.userId, t.createdAt),
    check('invite_points_ledger_delta_chk', sql`${t.delta} <> 0`),
    check('invite_points_ledger_balance_chk', sql`${t.balanceAfter} >= 0`),
    check('invite_points_ledger_spent_chk', sql`${t.spentPoints} >= 0`),
    check('invite_points_ledger_gift_chk', sql`${t.giftPoints} >= 0`),
    check(
      'invite_points_ledger_gift_row_chk',
      sql`${t.category} <> '邀请赠送' or (
        ${t.delta} > 0
        and ${t.giftPoints} = ${t.delta}
        and ${t.spentPoints} > 0
        and ${t.sourceLedgerId} is not null
        and ${t.spenderUserId} is not null
      )`,
    ),
  ],
)

export type ReferralSettingsRow = typeof referralSettings.$inferSelect
export type InvitePointsLedgerRow = typeof invitePointsLedger.$inferSelect
