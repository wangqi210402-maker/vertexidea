import {
  pgTable,
  text,
  timestamp,
  integer,
  varchar,
  jsonb,
  index,
} from 'drizzle-orm/pg-core'
import { organizations } from './organizations.js'
import { projects } from './projects.js'
import { users } from './users.js'

export const jobs = pgTable(
  'jobs',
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
    module: varchar('module', { length: 64 }).notNull(),
    feature: varchar('feature', { length: 128 }).notNull(),
    status: varchar('status', { length: 32 }).notNull().default('queued'),
    progress: integer('progress').notNull().default(0),
    costPoints: integer('cost_points').notNull().default(0),
    input: jsonb('input').notNull().default({}),
    errorMessage: text('error_message'),
    /** Soft channel hint — nullable; never a secret. */
    providerKey: varchar('provider_key', { length: 64 }),
    providerRef: varchar('provider_ref', { length: 256 }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('jobs_org_project_status_created_idx').on(
      t.orgId,
      t.projectId,
      t.status,
      t.createdAt,
    ),
    index('jobs_user_created_idx').on(t.userId, t.createdAt),
  ],
)

export const jobOutputs = pgTable(
  'job_outputs',
  {
    id: text('id').primaryKey(),
    jobId: text('job_id')
      .notNull()
      .references(() => jobs.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 32 }).notNull(),
    url: text('url'),
    objectKey: text('object_key'),
    /** Web-preview sibling for job thumbs (`.thumb.webp`). */
    thumbObjectKey: text('thumb_object_key'),
    bucket: text('bucket'),
    mimeType: varchar('mime_type', { length: 128 }),
    width: integer('width'),
    height: integer('height'),
    durationMs: integer('duration_ms'),
    meta: jsonb('meta').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('job_outputs_job_idx').on(t.jobId)],
)

export type JobRow = typeof jobs.$inferSelect
export type NewJobRow = typeof jobs.$inferInsert
export type JobOutputRow = typeof jobOutputs.$inferSelect
export type NewJobOutputRow = typeof jobOutputs.$inferInsert
