import {
  pgTable,
  text,
  timestamp,
  integer,
  varchar,
  bigint,
  boolean,
  index,
} from 'drizzle-orm/pg-core'
import { organizations } from './organizations.js'
import { projects } from './projects.js'
import { users } from './users.js'

export const products = pgTable(
  'products',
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
    sku: varchar('sku', { length: 128 }),
    /** Brand / category label (shore parity). */
    category: varchar('category', { length: 128 }).notNull().default(''),
    status: varchar('status', { length: 32 }).notNull().default('draft'),
    coverAssetId: text('cover_asset_id'),
    coverUrl: text('cover_url'),
    coverObjectKey: text('cover_object_key'),
    tags: text('tags').array().notNull().default([]),
    visibility: varchar('visibility', { length: 32 }).notNull().default('project'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('products_org_project_idx').on(t.orgId, t.projectId),
    index('products_org_project_category_idx').on(
      t.orgId,
      t.projectId,
      t.category,
    ),
  ],
)

export const productAssets = pgTable(
  'product_assets',
  {
    id: text('id').primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    orgId: text('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    objectKey: text('object_key').notNull(),
    label: varchar('label', { length: 256 }).notNull(),
    angle: varchar('angle', { length: 32 }),
    isPrimary: boolean('is_primary').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('product_assets_product_idx').on(t.productId, t.sortOrder),
    index('product_assets_org_project_idx').on(t.orgId, t.projectId),
  ],
)

export const productCategories = pgTable(
  'product_categories',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 128 }).notNull(),
    builtIn: boolean('built_in').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('product_categories_org_project_idx').on(
      t.orgId,
      t.projectId,
      t.sortOrder,
    ),
  ],
)

export const assets = pgTable(
  'assets',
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
    kind: varchar('kind', { length: 32 }).notNull(),
    mimeType: varchar('mime_type', { length: 128 }).notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull().default(0),
    /** Legacy / external URL; prefer objectKey + signed URL at read time. */
    url: text('url').notNull().default(''),
    objectKey: text('object_key'),
    bucket: text('bucket'),
    sku: varchar('sku', { length: 128 }),
    width: integer('width'),
    height: integer('height'),
    durationMs: integer('duration_ms'),
    tags: text('tags').array().notNull().default([]),
    visibility: varchar('visibility', { length: 32 }).notNull().default('project'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('assets_org_project_idx').on(t.orgId, t.projectId)],
)

export const templates = pgTable(
  'templates',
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
    title: varchar('title', { length: 256 }).notNull(),
    kind: varchar('kind', { length: 32 }).notNull(),
    moduleId: varchar('module_id', { length: 64 }).notNull(),
    featureId: varchar('feature_id', { length: 128 }),
    thumbUrl: text('thumb_url'),
    tags: text('tags').array().notNull().default([]),
    visibility: varchar('visibility', { length: 32 }).notNull().default('project'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('templates_org_project_idx').on(t.orgId, t.projectId)],
)

export const resourceShares = pgTable(
  'resource_shares',
  {
    id: text('id').primaryKey(),
    resourceType: varchar('resource_type', { length: 32 }).notNull(),
    resourceId: text('resource_id').notNull(),
    fromProjectId: text('from_project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    toProjectId: text('to_project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    mode: varchar('mode', { length: 32 }).notNull().default('read'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('resource_shares_to_project_idx').on(t.toProjectId),
    index('resource_shares_resource_idx').on(t.resourceType, t.resourceId),
  ],
)

export type ProductRow = typeof products.$inferSelect
export type ProductAssetRow = typeof productAssets.$inferSelect
export type ProductCategoryRow = typeof productCategories.$inferSelect
export type AssetRow = typeof assets.$inferSelect
export type TemplateRow = typeof templates.$inferSelect
export type ResourceShareRow = typeof resourceShares.$inferSelect
