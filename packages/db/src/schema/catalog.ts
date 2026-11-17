import { sql } from 'drizzle-orm'
import {
  pgTable,
  text,
  timestamp,
  integer,
  varchar,
  bigint,
  boolean,
  index,
  uniqueIndex,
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
    /** Web-preview sibling of cover (grids). */
    coverThumbObjectKey: text('cover_thumb_object_key'),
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
    /** Web-preview sibling (`.thumb.webp`). */
    thumbObjectKey: text('thumb_object_key'),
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
    /** Web-preview sibling (`.thumb.webp`). */
    thumbObjectKey: text('thumb_object_key'),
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
    /** Stable progressive-preview MP4 URL (hover stream). */
    previewVideoUrl: text('preview_video_url'),
    tags: text('tags').array().notNull().default([]),
    visibility: varchar('visibility', { length: 32 }).notNull().default('project'),
    /** system = seeded catalog; user = POST /templates (default). */
    origin: varchar('origin', { length: 16 }).notNull().default('user'),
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

/** Project-private image-set taxonomy (template-center 套图). */
export const imageSetGroups = pgTable(
  'image_set_groups',
  {
    id: text('id').primaryKey(),
    orgId: text('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 128 }).notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('image_set_groups_org_project_name_uidx').on(
      t.orgId,
      t.projectId,
      t.name,
    ),
    index('image_set_groups_org_project_idx').on(
      t.orgId,
      t.projectId,
      t.sortOrder,
    ),
  ],
)

export const imageSets = pgTable(
  'image_sets',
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
    groupId: text('group_id')
      .notNull()
      .references(() => imageSetGroups.id, { onDelete: 'restrict' }),
    name: varchar('name', { length: 256 }).notNull(),
    coverObjectKey: text('cover_object_key'),
    sceneCount: integer('scene_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('image_sets_org_project_idx').on(t.orgId, t.projectId),
    index('image_sets_org_project_group_idx').on(
      t.orgId,
      t.projectId,
      t.groupId,
    ),
  ],
)

export const imageSetScenes = pgTable(
  'image_set_scenes',
  {
    id: text('id').primaryKey(),
    setId: text('set_id')
      .notNull()
      .references(() => imageSets.id, { onDelete: 'cascade' }),
    orgId: text('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    objectKey: text('object_key').notNull(),
    thumbObjectKey: text('thumb_object_key'),
    name: varchar('name', { length: 256 }).notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('image_set_scenes_set_idx').on(t.setId, t.sortOrder),
    index('image_set_scenes_org_project_idx').on(t.orgId, t.projectId),
  ],
)

export const libraryCategories = pgTable(
  'library_categories',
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
    kind: varchar('kind', { length: 16 }).notNull(),
    name: varchar('name', { length: 128 }).notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('library_categories_org_project_kind_name_uidx').on(
      t.orgId,
      t.projectId,
      t.kind,
      t.name,
    ),
    index('library_categories_org_project_kind_idx').on(
      t.orgId,
      t.projectId,
      t.kind,
      t.sortOrder,
    ),
  ],
)

export const libraryModels = pgTable(
  'library_models',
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
    /** system = skill-pack virtual model; user = created in the library. */
    origin: varchar('origin', { length: 16 }).notNull().default('user'),
    categoryId: text('category_id').references(() => libraryCategories.id, {
      onDelete: 'set null',
    }),
    code: varchar('code', { length: 32 }),
    name: varchar('name', { length: 256 }).notNull(),
    notes: text('notes'),
    hair: varchar('hair', { length: 128 }),
    vibe: varchar('vibe', { length: 128 }),
    suitable: varchar('suitable', { length: 256 }),
    coverObjectKey: text('cover_object_key'),
    /** Web-preview sibling of cover (grids). */
    coverThumbObjectKey: text('cover_thumb_object_key'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('library_models_org_project_code_uidx')
      .on(t.orgId, t.projectId, t.code)
      .where(sql`${t.code} is not null`),
    index('library_models_org_project_idx').on(t.orgId, t.projectId),
    index('library_models_org_project_category_idx').on(
      t.orgId,
      t.projectId,
      t.categoryId,
    ),
  ],
)

export const libraryModelSlots = pgTable(
  'library_model_slots',
  {
    id: text('id').primaryKey(),
    modelId: text('model_id')
      .notNull()
      .references(() => libraryModels.id, { onDelete: 'cascade' }),
    orgId: text('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    role: varchar('role', { length: 16 }).notNull(),
    objectKey: text('object_key').notNull(),
    thumbObjectKey: text('thumb_object_key'),
    sortOrder: integer('sort_order').notNull().default(0),
    /** APIMart Seedance private-avatar id when registered. */
    seedanceAssetId: text('seedance_asset_id'),
    /** `asset://…` URL for Seedance image_urls (Active only). */
    seedanceAssetUrl: text('seedance_asset_url'),
    /** Active | Failed | processing | … */
    seedanceAssetStatus: varchar('seedance_asset_status', { length: 32 }),
    seedanceSyncedAt: timestamp('seedance_synced_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('library_model_slots_model_role_uidx')
      .on(t.modelId, t.role)
      .where(sql`${t.role} in ('identity', 'fullbody')`),
    index('library_model_slots_model_idx').on(t.modelId, t.sortOrder),
    index('library_model_slots_org_project_idx').on(t.orgId, t.projectId),
  ],
)

export const libraryGarments = pgTable(
  'library_garments',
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
    categoryId: text('category_id').references(() => libraryCategories.id, {
      onDelete: 'set null',
    }),
    name: varchar('name', { length: 256 }).notNull(),
    notes: text('notes'),
    color: varchar('color', { length: 64 }),
    style: varchar('style', { length: 128 }),
    hemNote: varchar('hem_note', { length: 256 }),
    coverObjectKey: text('cover_object_key'),
    /** Web-preview sibling of cover (grids). */
    coverThumbObjectKey: text('cover_thumb_object_key'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('library_garments_org_project_idx').on(t.orgId, t.projectId),
    index('library_garments_org_project_category_idx').on(
      t.orgId,
      t.projectId,
      t.categoryId,
    ),
  ],
)

export const libraryGarmentMedia = pgTable(
  'library_garment_media',
  {
    id: text('id').primaryKey(),
    garmentId: text('garment_id')
      .notNull()
      .references(() => libraryGarments.id, { onDelete: 'cascade' }),
    orgId: text('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    role: varchar('role', { length: 16 }).notNull(),
    objectKey: text('object_key').notNull(),
    thumbObjectKey: text('thumb_object_key'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('library_garment_media_primary_uidx')
      .on(t.garmentId)
      .where(sql`${t.role} = 'primary'`),
    index('library_garment_media_garment_idx').on(t.garmentId, t.sortOrder),
    index('library_garment_media_org_project_idx').on(t.orgId, t.projectId),
  ],
)

export const libraryScenes = pgTable(
  'library_scenes',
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
    categoryId: text('category_id').references(() => libraryCategories.id, {
      onDelete: 'set null',
    }),
    name: varchar('name', { length: 256 }).notNull(),
    notes: text('notes'),
    coverObjectKey: text('cover_object_key'),
    /** Web-preview sibling of cover (grids). */
    coverThumbObjectKey: text('cover_thumb_object_key'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('library_scenes_org_project_idx').on(t.orgId, t.projectId),
    index('library_scenes_org_project_category_idx').on(
      t.orgId,
      t.projectId,
      t.categoryId,
    ),
  ],
)

export const librarySceneMedia = pgTable(
  'library_scene_media',
  {
    id: text('id').primaryKey(),
    sceneId: text('scene_id')
      .notNull()
      .references(() => libraryScenes.id, { onDelete: 'cascade' }),
    orgId: text('org_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    role: varchar('role', { length: 16 }).notNull(),
    objectKey: text('object_key').notNull(),
    thumbObjectKey: text('thumb_object_key'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex('library_scene_media_primary_uidx')
      .on(t.sceneId)
      .where(sql`${t.role} = 'primary'`),
    index('library_scene_media_scene_idx').on(t.sceneId, t.sortOrder),
    index('library_scene_media_org_project_idx').on(t.orgId, t.projectId),
  ],
)

export type ProductRow = typeof products.$inferSelect
export type ProductAssetRow = typeof productAssets.$inferSelect
export type ProductCategoryRow = typeof productCategories.$inferSelect
export type AssetRow = typeof assets.$inferSelect
export type TemplateRow = typeof templates.$inferSelect
export type ResourceShareRow = typeof resourceShares.$inferSelect
export type ImageSetGroupRow = typeof imageSetGroups.$inferSelect
export type ImageSetRow = typeof imageSets.$inferSelect
export type ImageSetSceneRow = typeof imageSetScenes.$inferSelect
export type LibraryCategoryRow = typeof libraryCategories.$inferSelect
export type LibraryModelRow = typeof libraryModels.$inferSelect
export type LibraryModelSlotRow = typeof libraryModelSlots.$inferSelect
export type LibraryGarmentRow = typeof libraryGarments.$inferSelect
export type LibraryGarmentMediaRow = typeof libraryGarmentMedia.$inferSelect
export type LibrarySceneRow = typeof libraryScenes.$inferSelect
export type LibrarySceneMediaRow = typeof librarySceneMedia.$inferSelect
