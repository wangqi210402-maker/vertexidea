import {
  pgTable,
  text,
  timestamp,
  varchar,
  boolean,
  uniqueIndex,
} from 'drizzle-orm/pg-core'

export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(),
    email: varchar('email', { length: 320 }).notNull(),
    passwordHash: text('password_hash').notNull(),
    displayName: varchar('display_name', { length: 256 }).notNull(),
    avatarUrl: text('avatar_url'),
    phoneE164: varchar('phone_e164', { length: 32 }),
    phoneMasked: varchar('phone_masked', { length: 32 }),
    phoneBound: boolean('phone_bound').notNull().default(false),
    roleGlobal: varchar('role_global', { length: 32 }).notNull().default('user'),
    /** active | suspended — admin oversight; login rejects suspended. */
    accountStatus: varchar('account_status', { length: 32 })
      .notNull()
      .default('active'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex('users_email_uidx').on(t.email)],
)

export type User = typeof users.$inferSelect
export type NewUser = typeof users.$inferInsert
