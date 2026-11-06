import type { Job } from '@vertexidea/shared'
import type {
  AdminTemplateRow,
  Asset,
  Me,
  Notification,
  PointsLedgerEntry,
  Product,
  Template,
} from '@vertexidea/shared'
import type {
  WorkbenchCapability,
  WorkbenchGuide,
  WorkbenchRecentItem,
  WorkbenchStat,
} from '@vertexidea/shared'
import {
  createEntityIndex,
  type EntityIndex,
  type IndexableEntity,
} from '@vertexidea/shared/algo/server'
import { resetRuntimePasswords } from '../auth/tokens.js'
import { createSeed, type SeedBundle } from './seed.js'
import { IdempotencyStore } from './idempotency.js'

type IndexedProduct = IndexableEntity & { product: Product }
type IndexedTemplate = IndexableEntity & { template: Template }
type IndexedAsset = IndexableEntity & { asset: Asset }
type IndexedJob = IndexableEntity & { job: Job }

/**
 * Normalized in-memory authority store + entity indexes.
 * Handlers mutate here, then call algo/server for search/page/summary/etc.
 */
export class MockDb {
  users: Record<string, Me> = {}
  notifications: Notification[] = []
  jobs: Job[] = []
  products: Product[] = []
  templates: Template[] = []
  adminTemplates: AdminTemplateRow[] = []
  assets: Asset[] = []
  ledger: PointsLedgerEntry[] = []
  capabilities: WorkbenchCapability[] = []
  stats: WorkbenchStat[] = []
  guides: WorkbenchGuide[] = []
  recentGenerations: WorkbenchRecentItem[] = []

  productIndex: EntityIndex<IndexedProduct> = createEntityIndex([])
  templateIndex: EntityIndex<IndexedTemplate> = createEntityIndex([])
  assetIndex: EntityIndex<IndexedAsset> = createEntityIndex([])
  jobIndex: EntityIndex<IndexedJob> = createEntityIndex([])

  readonly idempotency = new IdempotencyStore()

  private seq = 0

  constructor() {
    this.reset()
  }

  reset(seed: SeedBundle = createSeed()): void {
    this.users = structuredClone(seed.users)
    this.notifications = structuredClone(seed.notifications)
    this.jobs = structuredClone(seed.jobs)
    this.products = structuredClone(seed.products)
    this.templates = structuredClone(seed.templates)
    this.adminTemplates = structuredClone(seed.adminTemplates)
    this.assets = structuredClone(seed.assets)
    this.ledger = structuredClone(seed.ledger)
    this.capabilities = structuredClone(seed.capabilities)
    this.stats = structuredClone(seed.stats)
    this.guides = structuredClone(seed.guides)
    this.recentGenerations = structuredClone(seed.recentGenerations)
    this.idempotency.clear()
    this.seq = 100
    resetRuntimePasswords()
    this.reindex()
  }

  nextId(prefix: string): string {
    this.seq += 1
    return `${prefix}_${this.seq}`
  }

  getUser(userId: string): Me | undefined {
    return this.users[userId]
  }

  updateUser(userId: string, patch: Partial<Me>): Me {
    const current = this.users[userId]
    if (!current) {
      throw new Error(`user ${userId} missing`)
    }
    const next: Me = { ...current, ...patch, id: current.id }
    this.users[userId] = next
    return next
  }

  setNotifications(next: Notification[]): void {
    this.notifications = next
  }

  upsertJob(job: Job): void {
    const idx = this.jobs.findIndex((j) => j.id === job.id)
    if (idx >= 0) this.jobs[idx] = job
    else this.jobs.unshift(job)
    this.reindexJobs()
  }

  addProduct(product: Product): void {
    this.products.unshift(product)
    this.reindexProducts()
  }

  addTemplate(template: Template): void {
    this.templates.unshift(template)
    this.reindexTemplates()
  }

  addAsset(asset: Asset): void {
    this.assets.unshift(asset)
    this.reindexAssets()
  }

  debitPoints(userId: string, cost: number, reason: string, jobId: string): void {
    const user = this.users[userId]
    if (!user) return
    const balanceAfter = user.pointsBalance - cost
    this.users[userId] = { ...user, pointsBalance: balanceAfter }
    this.ledger.unshift({
      id: this.nextId('ldg'),
      delta: -cost,
      balanceAfter,
      reason,
      category: '任务扣费',
      jobId,
      createdAt: new Date().toISOString(),
    })
    this.syncPointsStat(userId)
  }

  private syncPointsStat(userId: string): void {
    const user = this.users[userId]
    if (!user) return
    this.stats = this.stats.map((s) =>
      s.id === 'stat_points' ? { ...s, value: user.pointsBalance } : s,
    )
  }

  reindex(): void {
    this.reindexProducts()
    this.reindexTemplates()
    this.reindexAssets()
    this.reindexJobs()
  }

  reindexProducts(): void {
    this.productIndex = createEntityIndex(
      this.products.map((product) => ({
        id: product.id,
        text: [product.name, product.sku ?? ''],
        tags: product.tags,
        updatedAt: product.updatedAt,
        product,
      })),
    )
  }

  reindexTemplates(): void {
    this.templateIndex = createEntityIndex(
      this.templates.map((template) => ({
        id: template.id,
        text: [template.title, template.moduleId, template.featureId ?? ''],
        tags: template.tags,
        updatedAt: template.updatedAt,
        template,
      })),
    )
  }

  reindexAssets(): void {
    this.assetIndex = createEntityIndex(
      this.assets.map((asset) => ({
        id: asset.id,
        text: [asset.name, asset.kind, asset.mimeType, asset.sku ?? ''],
        tags: asset.tags,
        updatedAt: asset.updatedAt,
        asset,
      })),
    )
  }

  reindexJobs(): void {
    this.jobIndex = createEntityIndex(
      this.jobs.map((job) => ({
        id: job.id,
        text: [job.module, job.feature, job.status, job.id],
        tags: [job.module, job.feature, job.status],
        updatedAt: job.updatedAt,
        job,
      })),
    )
  }
}

/** Process-wide mock DB singleton. */
export const mockDb = new MockDb()

export function resetMockDb(): void {
  mockDb.reset()
}
