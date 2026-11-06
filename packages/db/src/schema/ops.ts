import {
  pgTable,
  text,
  timestamp,
  varchar,
  jsonb,
  integer,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core'
import { organizations } from './organizations.js'
import { users } from './users.js'

export const idempotencyRecords = pgTable(
  'idempotency_records',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    route: varchar('route', { length: 256 }).notNull(),
    key: varchar('key', { length: 256 }).notNull(),
    status: integer('status').notNull(),
    body: jsonb('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('idempotency_user_route_key_uidx').on(t.userId, t.route, t.key),
  ],
)

export const auditEvents = pgTable(
  'audit_events',
  {
    id: text('id').primaryKey(),
    actorId: text('actor_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    orgId: text('org_id').references(() => organizations.id, {
      onDelete: 'set null',
    }),
    action: varchar('action', { length: 128 }).notNull(),
    target: varchar('target', { length: 256 }),
    payload: jsonb('payload').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('audit_events_org_created_idx').on(t.orgId, t.createdAt),
    index('audit_events_actor_created_idx').on(t.actorId, t.createdAt),
  ],
)

export const outboxEvents = pgTable(
  'outbox_events',
  {
    id: text('id').primaryKey(),
    aggregateType: varchar('aggregate_type', { length: 64 }).notNull(),
    aggregateId: text('aggregate_id').notNull(),
    eventType: varchar('event_type', { length: 128 }).notNull(),
    payload: jsonb('payload').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
  },
  (t) => [
    index('outbox_unpublished_idx').on(t.publishedAt, t.createdAt),
    index('outbox_aggregate_idx').on(t.aggregateType, t.aggregateId),
  ],
)

export type IdempotencyRecord = typeof idempotencyRecords.$inferSelect
export type AuditEvent = typeof auditEvents.$inferSelect
export type OutboxEvent = typeof outboxEvents.$inferSelect
