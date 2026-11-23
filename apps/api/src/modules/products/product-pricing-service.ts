import { eq } from 'drizzle-orm'
import { productPrices } from '@vertexidea/db'
import {
  VERTEX_PRODUCTS,
  getVertexProduct,
  listVertexProductsByCategory,
  priceCardFromStored,
  priceProductCostView,
  productBillingResolutions,
  productCostViews,
  quoteProductTier,
  type AdminProductPrice,
  type UpsertProductPriceRequest,
  type VertexProductCategory,
  VertexProductCategory as Category,
} from '@vertexidea/shared'
import { loadKnownModelCosts } from '../channels/pricing/pricing-service.js'
import type { Db } from '../../infra/pg.js'
import { AppError } from '../../http/errors.js'

export class ProductPricingService {
  constructor(private readonly db: Db) {}

  /** Per-task quote at one resolution. Null if missing, disabled, or that tier is unset. */
  async quote(code: string, resolution?: string | null): Promise<number | null> {
    const [row] = await this.db
      .select()
      .from(productPrices)
      .where(eq(productPrices.code, code))
      .limit(1)
    if (!row || !row.enabled) return null
    const product = getVertexProduct(code)
    const selected =
      (typeof resolution === 'string' && resolution.trim()) ||
      product?.locks.defaultResolution ||
      null
    const card = priceCardFromStored(row.points, row.tiersJson)
    return (
      quoteProductTier({
        code,
        points: card.points,
        tiers: card.tiers,
        resolution: selected,
      })?.points ?? null
    )
  }

  async listByCategory(
    category: VertexProductCategory = Category.VertexImagine,
  ): Promise<AdminProductPrice[]> {
    const defs = listVertexProductsByCategory(category)
    const rows = await this.db
      .select()
      .from(productPrices)
      .where(eq(productPrices.category, category))
    const byCode = new Map(rows.map((r) => [r.code, r]))
    const known = await loadKnownModelCosts(this.db)

    return defs.map((def) =>
      this.present(def.code, byCode.get(def.code), known),
    )
  }

  async upsert(
    code: string,
    body: UpsertProductPriceRequest,
  ): Promise<AdminProductPrice> {
    const def = getVertexProduct(code)
    if (!def) throw AppError.notFound('产品未在注册表中')
    const tiers = this.readTiers(def.code, body.tiers)
    const points = tiers[def.locks.defaultResolution] ?? 0

    const now = new Date()
    const name = body.name?.trim() || def.displayName
    const enabled = body.enabled ?? true

    await this.db
      .insert(productPrices)
      .values({
        code: def.code,
        category: def.category,
        name,
        points,
        tiersJson: tiers,
        billUnit: 'per_call',
        enabled,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: productPrices.code,
        set: {
          name,
          points,
          tiersJson: tiers,
          billUnit: 'per_call',
          enabled,
          updatedAt: now,
        },
      })

    const known = await loadKnownModelCosts(this.db)
    return this.present(
      def.code,
      {
        name,
        points,
        tiersJson: tiers,
        billUnit: 'per_call',
        enabled,
        updatedAt: now,
      },
      known,
    )
  }

  private readTiers(code: string, raw: unknown): Record<string, number> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw AppError.validation('请按分辨率填写积分')
    }
    const expected = productBillingResolutions(code)
    const bag = raw as Record<string, unknown>
    const extra = Object.keys(bag).filter((key) => !expected.includes(key))
    if (extra.length > 0) {
      throw AppError.validation(`分辨率 ${extra[0]} 不在该产品内`)
    }
    const tiers: Record<string, number> = {}
    for (const resolution of expected) {
      const points = bag[resolution]
      if (!Number.isInteger(points) || (points as number) < 0) {
        throw AppError.validation(`请填写 ${resolution} 的积分`)
      }
      tiers[resolution] = points as number
    }
    return tiers
  }

  private present(
    code: string,
    row:
      | {
          name: string
          points: number
          tiersJson: Record<string, number> | null
          billUnit: string
          enabled: boolean
          updatedAt: Date
        }
      | undefined,
    known: Awaited<ReturnType<typeof loadKnownModelCosts>>,
  ): AdminProductPrice {
    const def = getVertexProduct(code)
    if (!def) throw AppError.notFound('产品未在注册表中')
    const card = priceCardFromStored(row?.points ?? def.defaultPoints, row?.tiersJson)
    const flat = card.tiers == null
    const fallback = row?.points ?? def.defaultPoints
    return {
      code: def.code,
      category: def.category,
      name: row?.name ?? def.displayName,
      points: flat
        ? fallback
        : (card.tiers?.[def.locks.defaultResolution] ?? fallback),
      flat,
      tiers: productBillingResolutions(def.code).map((resolution) => ({
        resolution,
        points: flat ? fallback : (card.tiers?.[resolution] ?? null),
        costViews: productCostViews(def.code, resolution).map((view) =>
          priceProductCostView(view, known),
        ),
      })),
      billUnit: (row?.billUnit as AdminProductPrice['billUnit']) ?? 'per_call',
      enabled: row?.enabled ?? true,
      updatedAt: row?.updatedAt?.toISOString(),
    }
  }

  async seedDefaults(): Promise<void> {
    for (const def of VERTEX_PRODUCTS) {
      const [existing] = await this.db
        .select()
        .from(productPrices)
        .where(eq(productPrices.code, def.code))
        .limit(1)
      if (existing) continue
      await this.db.insert(productPrices).values({
        code: def.code,
        category: def.category,
        name: def.displayName,
        points: def.defaultPoints,
        billUnit: 'per_call',
        enabled: true,
        updatedAt: new Date(),
      })
    }
  }
}
