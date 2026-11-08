import { eq } from 'drizzle-orm'
import { productPrices } from '@vertexidea/db'
import {
  VERTEX_PRODUCTS,
  getVertexProduct,
  listVertexProductsByCategory,
  type AdminProductPrice,
  type UpsertProductPriceRequest,
  type VertexProductCategory,
  VertexProductCategory as Category,
} from '@vertexidea/shared'
import type { Db } from '../../infra/pg.js'
import { AppError } from '../../http/errors.js'

export class ProductPricingService {
  constructor(private readonly db: Db) {}

  /** User-facing per-call quote. Null if missing or disabled. */
  async quote(code: string): Promise<number | null> {
    const [row] = await this.db
      .select()
      .from(productPrices)
      .where(eq(productPrices.code, code))
      .limit(1)
    if (!row || !row.enabled) return null
    return row.points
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

    return defs.map((def) => {
      const row = byCode.get(def.code)
      return {
        code: def.code,
        category: def.category,
        name: row?.name ?? def.displayName,
        points: row?.points ?? def.defaultPoints,
        billUnit: (row?.billUnit as AdminProductPrice['billUnit']) ?? 'per_call',
        enabled: row?.enabled ?? true,
        updatedAt: row?.updatedAt?.toISOString(),
      }
    })
  }

  async upsert(
    code: string,
    body: UpsertProductPriceRequest,
  ): Promise<AdminProductPrice> {
    const def = getVertexProduct(code)
    if (!def) throw AppError.notFound('Product not found in registry')
    if (!Number.isInteger(body.points) || body.points < 0) {
      throw AppError.validation('points must be a non-negative integer')
    }

    const now = new Date()
    const name = body.name?.trim() || def.displayName
    const enabled = body.enabled ?? true

    await this.db
      .insert(productPrices)
      .values({
        code: def.code,
        category: def.category,
        name,
        points: body.points,
        billUnit: 'per_call',
        enabled,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: productPrices.code,
        set: {
          name,
          points: body.points,
          billUnit: 'per_call',
          enabled,
          updatedAt: now,
        },
      })

    return {
      code: def.code,
      category: def.category,
      name,
      points: body.points,
      billUnit: 'per_call',
      enabled,
      updatedAt: now.toISOString(),
    }
  }

  /** Ensure registry products exist in DB with default points. */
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
