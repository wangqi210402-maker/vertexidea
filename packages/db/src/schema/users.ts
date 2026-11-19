import { sql } from 'drizzle-orm'
import {
  pgTable,
  text,
  timestamp,
  varchar,
  boolean,
  uniqueIndex,
  check,
} from 'drizzle-orm/pg-core'

export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(),
    email: varchar('email', { length: 320 }),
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
    /** Preferred image download format for job exports: jpg | png | webp. */
    exportImageFormat: varchar('export_image_format', { length: 8 })
      .notNull()
      .default('jpg'),
    /** JSON array of four imagegen shortcut feature ids. Null uses the product default. */
    imagegenShortcutIds: text('imagegen_shortcut_ids'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('users_email_uidx')
      .on(t.email)
      .where(sql`${t.email} is not null`),
    uniqueIndex('users_phone_e164_uidx')
      .on(t.phoneE164)
      .where(sql`${t.phoneE164} is not null`),
    check(
      'users_login_id_chk',
      sql`${t.email} is not null or ${t.phoneE164} is not null`,
    ),
  ],
)

export type User = typeof users.$inferSelect
export type NewUser = typeof users.$inferInsert
