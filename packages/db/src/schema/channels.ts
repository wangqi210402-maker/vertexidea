import {
  pgTable,
  text,
  timestamp,
  integer,
  varchar,
  boolean,
  jsonb,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core'
import { egressProxies } from './egress-proxies.js'

/** Upstream channel registry — secrets never leave the API process. */
export const providerChannels = pgTable('provider_channels', {
  id: text('id').primaryKey(),
  title: varchar('title', { length: 128 }).notNull(),
  enabled: boolean('enabled').notNull().default(false),
  baseUrl: text('base_url').notNull(),
  secretCiphertext: text('secret_ciphertext'),
  /** Outbound proxy for the channel origin. Null = direct. */
  proxyId: text('proxy_id').references(() => egressProxies.id, {
    onDelete: 'set null',
  }),
  /** Inbound proxy for result files. Null = direct. */
  inboundProxyId: text('inbound_proxy_id').references(() => egressProxies.id, {
    onDelete: 'set null',
  }),
  settingsJson: jsonb('settings_json').$type<Record<string, unknown>>().default({}),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

/** Catalog model under a channel, tagged by modality. */
export const providerModels = pgTable(
  'provider_models',
  {
    id: text('id').primaryKey(),
    channelId: text('channel_id')
      .notNull()
      .references(() => providerChannels.id, { onDelete: 'cascade' }),
    modality: varchar('modality', { length: 32 }).notNull(),
    modelKey: varchar('model_key', { length: 256 }).notNull(),
    label: varchar('label', { length: 256 }).notNull(),
    enabled: boolean('enabled').notNull().default(true),
    capabilitiesJson: jsonb('capabilities_json')
      .$type<Record<string, unknown>>()
      .default({}),
    sort: integer('sort').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('provider_models_channel_idx').on(t.channelId),
    index('provider_models_modality_idx').on(t.channelId, t.modality),
    uniqueIndex('provider_models_channel_key_uidx').on(t.channelId, t.modelKey),
  ],
)

/**
 * Price card for a catalog model.
 * `points` is the per-call amount, or the default resolution's unit price.
 * `tiers_json` maps capability resolution tokens to points. Null means per call.
 */
export const modelPrices = pgTable('model_prices', {
  modelId: text('model_id')
    .primaryKey()
    .references(() => providerModels.id, { onDelete: 'cascade' }),
  billUnit: varchar('bill_unit', { length: 32 }).notNull().default('per_call'),
  points: integer('points').notNull().default(0),
  tiersJson: jsonb('tiers_json').$type<Record<string, number> | null>(),
  note: text('note'),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

/**
 * Upstream cost card for a catalog model.
 * `cost_fen` is the per-call amount, or the default resolution's unit cost.
 * 1 fen = ¥0.01. At 100 points per yuan this is the same integer as a selling point.
 * `tiers_json` maps capability resolution tokens to fen. Null means per call.
 */
export const modelCosts = pgTable('model_costs', {
  modelId: text('model_id')
    .primaryKey()
    .references(() => providerModels.id, { onDelete: 'cascade' }),
  billUnit: varchar('bill_unit', { length: 32 }).notNull().default('per_call'),
  costFen: integer('cost_fen').notNull().default(0),
  tiersJson: jsonb('tiers_json').$type<Record<string, number> | null>(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

export type ProviderChannel = typeof providerChannels.$inferSelect
export type ProviderModel = typeof providerModels.$inferSelect
export type ModelPrice = typeof modelPrices.$inferSelect
export type ModelCost = typeof modelCosts.$inferSelect
