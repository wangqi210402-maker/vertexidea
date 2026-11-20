import {
  pgTable,
  text,
  timestamp,
  integer,
  varchar,
  jsonb,
  boolean,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core'
import { organizations } from './organizations.js'
import { projects } from './projects.js'
import { users } from './users.js'
import { products } from './catalog.js'
import { jobs } from './jobs.js'

/** One seller packet. Bytes live in OSS; this row keeps the step and the copy. */
export const replicaPackets = pgTable(
  'replica_packets',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    name: varchar('name', { length: 256 }).notNull(),
    state: varchar('state', { length: 32 }).notNull().default('imported'),
    sellerText: text('seller_text').notNull().default(''),
    shopUrl: text('shop_url'),
    fields: jsonb('fields').$type<Record<string, string>>().notNull().default({}),
    spec: jsonb('spec').$type<Record<string, string>>().notNull().default({}),
    productId: text('product_id').references(() => products.id, {
      onDelete: 'set null',
    }),
    productPhotoKeys: jsonb('product_photo_keys')
      .$type<string[]>()
      .notNull()
      .default([]),
    paramImage: boolean('param_image').notNull().default(false),
    template: jsonb('template').$type<{
      outfit: string | null
      scene: string | null
      style: string | null
    } | null>(),
    copies: jsonb('copies')
      .$type<Array<{ head: string; body: string }>>()
      .notNull()
      .default([]),
    imageText: jsonb('image_text').$type<unknown[]>().notNull().default([]),
    imageTextUndo: jsonb('image_text_undo')
      .$type<unknown[]>()
      .notNull()
      .default([]),
    detailUndo: jsonb('detail_undo').$type<unknown[]>().notNull().default([]),
    export: jsonb('export').$type<Record<string, unknown> | null>(),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('replica_packets_org_project_idx').on(t.orgId, t.projectId, t.updatedAt),
  ],
)

/** One path inside a packet. Images store an object key; text stores the body. */
export const replicaPacketFiles = pgTable(
  'replica_packet_files',
  {
    id: text('id').primaryKey(),
    packetId: text('packet_id')
      .notNull()
      .references(() => replicaPackets.id, { onDelete: 'cascade' }),
    orgId: text('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    relativePath: text('relative_path').notNull(),
    kind: varchar('kind', { length: 16 }).notNull(),
    role: varchar('role', { length: 32 }).notNull().default('other'),
    objectKey: text('object_key'),
    textBody: text('text_body'),
    regenerate: boolean('regenerate').notNull().default(false),
    approved: boolean('approved').notNull().default(false),
    sortIndex: integer('sort_index').notNull().default(0),
    jobId: text('job_id').references(() => jobs.id, { onDelete: 'set null' }),
    previousJobId: text('previous_job_id'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('replica_packet_files_path_uidx').on(t.packetId, t.relativePath),
    index('replica_packet_files_packet_idx').on(t.packetId, t.sortIndex),
    index('replica_packet_files_job_idx').on(t.jobId),
  ],
)

export type ReplicaPacketRow = typeof replicaPackets.$inferSelect
export type ReplicaPacketFileRow = typeof replicaPacketFiles.$inferSelect
