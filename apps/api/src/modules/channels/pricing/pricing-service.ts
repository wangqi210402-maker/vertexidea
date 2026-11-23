import { and, eq } from 'drizzle-orm'
import { modelCosts, modelPrices, providerModels } from '@vertexidea/db'
import {
  billUnitFor,
  billingResolutions,
  costCardFromStored,
  defaultBillingResolution,
  isPointsAmount,
  knownModelCost,
  priceCardFromStored,
  quoteChannelModel,
  type ChannelQuoteInput,
  type KnownModelCost,
  type ModelModality,
  type UpsertModelCostRequest,
  type UpsertModelPriceRequest,
} from '@vertexidea/shared'
import type { Db } from '../../../infra/pg.js'
import { AppError } from '../../../http/errors.js'

export type ModelPriceWriteResult = {
  modelId: string
  points: number
  billUnit: string
  tiers: Record<string, number> | null
}

export class PricingService {
  constructor(private readonly db: Db) {}

  async quoteChannel(input: ChannelQuoteInput): Promise<number> {
    const model = await this.findModel(input)
    if (!model) throw AppError.validation('未找到渠道模型，无法计价')
    const [price] = await this.db
      .select()
      .from(modelPrices)
      .where(eq(modelPrices.modelId, model.id))
      .limit(1)
    if (!price) throw AppError.validation('该模型尚未定价')

    const outcome = quoteChannelModel({
      modality: model.modality as ModelModality,
      capabilities: (model.capabilitiesJson as Record<string, unknown>) ?? {},
      card: priceCardFromStored(price.points, price.tiersJson),
      request: {
        resolution: input.resolution,
        durationSec: input.durationSec,
        count: input.count,
      },
    })
    if (!outcome.ok) throw AppError.validation(outcome.message)
    return outcome.points
  }

  async upsertPrice(
    modelId: string,
    body: UpsertModelPriceRequest,
  ): Promise<ModelPriceWriteResult> {
    const [model] = await this.db
      .select()
      .from(providerModels)
      .where(eq(providerModels.id, modelId))
      .limit(1)
    if (!model) throw AppError.notFound('模型不存在')

    const modality = model.modality as ModelModality
    const capabilities = (model.capabilitiesJson as Record<string, unknown>) ?? {}
    const billUnit = billUnitFor(modality, capabilities)
    const now = new Date()

    if (billUnit === 'per_call') {
      if (body.tiers && Object.keys(body.tiers).length > 0) {
        throw AppError.validation('按次模型不接受分辨率档位')
      }
      if (!isPointsAmount(body.points)) {
        throw AppError.validation('积分须为非负整数')
      }
      await this.write(modelId, billUnit, body.points, null, body.note, now)
      return { modelId, points: body.points, billUnit, tiers: null }
    }

    const resolutions = billingResolutions(modality, capabilities)
    const tiers = body.tiers
    if (!tiers) throw AppError.validation('请为每个分辨率填写积分')
    const keys = Object.keys(tiers)
    const extra = keys.filter((key) => !resolutions.includes(key))
    if (extra.length > 0) {
      throw AppError.validation('存在能力表之外的分辨率档位')
    }
    const missing = resolutions.filter((key) => !keys.includes(key))
    if (missing.length > 0) {
      throw AppError.validation(`缺少分辨率档位：${missing.join('、')}`)
    }
    for (const key of resolutions) {
      if (!isPointsAmount(tiers[key])) {
        throw AppError.validation('积分须为非负整数')
      }
    }
    const stored: Record<string, number> = {}
    for (const key of resolutions) stored[key] = tiers[key]!
    const preferred = defaultBillingResolution(modality, capabilities)
    const points = stored[preferred] ?? stored[resolutions[0]!] ?? 0
    await this.write(modelId, billUnit, points, stored, body.note, now)
    return { modelId, points, billUnit, tiers: stored }
  }

  async upsertCost(
    modelId: string,
    body: UpsertModelCostRequest,
  ): Promise<ModelPriceWriteResult> {
    const [model] = await this.db
      .select()
      .from(providerModels)
      .where(eq(providerModels.id, modelId))
      .limit(1)
    if (!model) throw AppError.notFound('模型不存在')

    const modality = model.modality as ModelModality
    const capabilities = (model.capabilitiesJson as Record<string, unknown>) ?? {}
    const billUnit = billUnitFor(modality, capabilities)
    const now = new Date()

    if (billUnit === 'per_call') {
      if (body.tiers && Object.keys(body.tiers).length > 0) {
        throw AppError.validation('按次模型不接受分辨率档位')
      }
      if (!isPointsAmount(body.fen)) {
        throw AppError.validation('成本须为非负整数分')
      }
      await this.writeCost(modelId, billUnit, body.fen, null, now)
      return { modelId, points: body.fen, billUnit, tiers: null }
    }

    const resolutions = billingResolutions(modality, capabilities)
    const tiers = body.tiers
    if (!tiers) throw AppError.validation('请为每个分辨率填写成本')
    const keys = Object.keys(tiers)
    const extra = keys.filter((key) => !resolutions.includes(key))
    if (extra.length > 0) {
      throw AppError.validation('存在能力表之外的分辨率档位')
    }
    const missing = resolutions.filter((key) => !keys.includes(key))
    if (missing.length > 0) {
      throw AppError.validation(`缺少分辨率档位：${missing.join('、')}`)
    }
    for (const key of resolutions) {
      if (!isPointsAmount(tiers[key])) {
        throw AppError.validation('成本须为非负整数分')
      }
    }
    const stored: Record<string, number> = {}
    for (const key of resolutions) stored[key] = tiers[key]!
    const preferred = defaultBillingResolution(modality, capabilities)
    const fen = stored[preferred] ?? stored[resolutions[0]!] ?? 0
    await this.writeCost(modelId, billUnit, fen, stored, now)
    return { modelId, points: fen, billUnit, tiers: stored }
  }

  private async findModel(input: ChannelQuoteInput) {
    if (input.modelId) {
      const [row] = await this.db
        .select()
        .from(providerModels)
        .where(eq(providerModels.id, input.modelId))
        .limit(1)
      return row ?? null
    }
    if (input.channelId && input.modelKey) {
      const [row] = await this.db
        .select()
        .from(providerModels)
        .where(
          and(
            eq(providerModels.channelId, input.channelId),
            eq(providerModels.modelKey, input.modelKey),
          ),
        )
        .limit(1)
      return row ?? null
    }
    return null
  }

  private async write(
    modelId: string,
    billUnit: string,
    points: number,
    tiers: Record<string, number> | null,
    note: string | null | undefined,
    now: Date,
  ): Promise<void> {
    await this.db
      .insert(modelPrices)
      .values({
        modelId,
        billUnit,
        points,
        tiersJson: tiers,
        note: note ?? null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: modelPrices.modelId,
        set: {
          points,
          tiersJson: tiers,
          note: note ?? null,
          billUnit,
          updatedAt: now,
        },
      })
  }

  private async writeCost(
    modelId: string,
    billUnit: string,
    fen: number,
    tiers: Record<string, number> | null,
    now: Date,
  ): Promise<void> {
    await this.db
      .insert(modelCosts)
      .values({
        modelId,
        billUnit,
        costFen: fen,
        tiersJson: tiers,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: modelCosts.modelId,
        set: {
          costFen: fen,
          tiersJson: tiers,
          billUnit,
          updatedAt: now,
        },
      })
  }
}

export async function loadKnownModelCosts(db: Db): Promise<KnownModelCost[]> {
  const rows = await db
    .select({
      channelId: providerModels.channelId,
      modelKey: providerModels.modelKey,
      modality: providerModels.modality,
      capabilities: providerModels.capabilitiesJson,
      cost: modelCosts,
    })
    .from(providerModels)
    .leftJoin(modelCosts, eq(modelCosts.modelId, providerModels.id))
  return rows.map((row) =>
    knownModelCost({
      channelId: row.channelId,
      modelKey: row.modelKey,
      modality: row.modality as ModelModality,
      capabilities: (row.capabilities as Record<string, unknown>) ?? {},
      card: row.cost
        ? costCardFromStored(row.cost.costFen, row.cost.tiersJson)
        : null,
    }),
  )
}
