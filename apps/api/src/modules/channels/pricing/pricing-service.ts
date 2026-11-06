import { eq } from 'drizzle-orm'
import { modelPrices, providerModels } from '@vertexidea/db'
import type { Db } from '../../../infra/pg.js'
import { AppError } from '../../../http/errors.js'

export class PricingService {
  constructor(private readonly db: Db) {}

  async quotePerCall(modelId: string | null | undefined): Promise<number | null> {
    if (!modelId) return null
    const [row] = await this.db
      .select()
      .from(modelPrices)
      .where(eq(modelPrices.modelId, modelId))
      .limit(1)
    if (!row) return null
    return row.points
  }

  async quoteByChannelModelKey(
    channelId: string,
    modelKey: string,
  ): Promise<number | null> {
    const rows = await this.db
      .select()
      .from(providerModels)
      .where(eq(providerModels.channelId, channelId))
    const match = rows.find((m) => m.modelKey === modelKey)
    if (!match) return null
    return this.quotePerCall(match.id)
  }

  async upsertPrice(
    modelId: string,
    points: number,
    note?: string | null,
  ): Promise<{ modelId: string; points: number; billUnit: string }> {
    if (!Number.isInteger(points) || points < 0) {
      throw AppError.validation('points must be a non-negative integer')
    }
    const [model] = await this.db
      .select()
      .from(providerModels)
      .where(eq(providerModels.id, modelId))
      .limit(1)
    if (!model) throw AppError.notFound('Model not found')

    const now = new Date()
    await this.db
      .insert(modelPrices)
      .values({
        modelId,
        billUnit: 'per_call',
        points,
        note: note ?? null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: modelPrices.modelId,
        set: {
          points,
          note: note ?? null,
          billUnit: 'per_call',
          updatedAt: now,
        },
      })

    return { modelId, points, billUnit: 'per_call' }
  }
}
