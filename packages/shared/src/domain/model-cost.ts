/**
 * Upstream model cost and the combined cost of a Vertex product submit.
 * Pure: recipes name the calls the pipelines actually make.
 * 1 fen = ¥0.01. With POINTS_PER_YUAN = 100, one fen is one selling point.
 */

import { POINTS_PER_YUAN } from './wallet.js'
import type { BillUnit, ChannelId, ModelModality } from './channels.js'
import {
  billUnitFor,
  defaultBillingResolution,
  isPointsAmount,
  presentChannelPrice,
  priceCardFromStored,
} from './model-billing.js'
import { EFFECT_REAR_SWAP_MODEL_KEY, EFFECT_STILL_SWAP_MODEL_KEY } from './effectgen.js'
import {
  MODEL_STUDIO_IMAGE_MODEL_KEY,
  modelStudioWireResolution,
} from './model-studio.js'
import {
  VERTEX_BUYER_SHOW_CODE,
  VERTEX_MODEL_STUDIO_CODE,
  VERTEX_MODEL_WHITE_CODE,
  VERTEX_REPLACE_CODE,
  VERTEX_REPLICATE_CODE,
  VERTEX_WHITE_BG_CODE,
  getVertexProduct,
  matchProductResolution,
} from './vertex-products.js'

/** Recognition model used by the product pipelines. */
export const DEEPSEEK_RECOGNITION_MODEL_KEY = 'deepseek-flash'

export type ModelCostTier = {
  resolution: string
  fen: number
}

export type CostCard = {
  fen: number
  tiers: Record<string, number> | null
}

export type KnownModelCost = {
  channelId: string
  modelKey: string
  saved: boolean
  billUnit: BillUnit
  /** Preferred unit, or the per-call amount. 0 when nothing is saved. */
  costFen: number
  tiers: Record<string, number>
}

export type ProductCostLine = {
  label: string
  channelId: ChannelId
  modelKey: string
  calls: number
  /** Capability resolution token. Null when the model bills per call. */
  resolution: string | null
  /**
   * task: part of one billed generation.
   * order: once for the whole submit, shared by every fanned-out task.
   */
  scope: 'task' | 'order'
}

/** One way a product can spend upstream calls on its default submit. */
export type ProductCostView = {
  id: string
  /** Empty when the product has a single path. */
  title: string
  /** Billed units in this default submit. The selling price is per unit. */
  units: number
  unitLabel: string
  /** What the numbers assume, so a different resolution is not mistaken for this sum. */
  basis: string
  lines: ProductCostLine[]
}

export type PricedCostLine = {
  label: string
  calls: number
  resolution: string | null
  scope: 'task' | 'order'
  unitFen: number | null
  lineFen: number | null
  missing: boolean
}

export type PricedCostView = {
  id: string
  title: string
  units: number
  unitLabel: string
  basis: string
  lines: PricedCostLine[]
  /** Cost of one billed task. Order-scoped lines are excluded. Null when a task line has no cost. */
  totalFen: number | null
  /** totalFen / units, rounded. Null when the task cost is unknown. */
  perUnitFen: number | null
}

const BANANA = EFFECT_STILL_SWAP_MODEL_KEY
const GPT = EFFECT_REAR_SWAP_MODEL_KEY
const STUDIO = MODEL_STUDIO_IMAGE_MODEL_KEY
const DEEPSEEK = DEEPSEEK_RECOGNITION_MODEL_KEY

function still(label: string, modelKey: string, calls: number, resolution: string): ProductCostLine {
  return { label, channelId: 'apimart', modelKey, calls, resolution, scope: 'task' }
}

function recognize(scope: 'task' | 'order' = 'task'): ProductCostLine {
  return {
    label: scope === 'order' ? '识别 · 整单一次' : '识别',
    channelId: 'deepseek',
    modelKey: DEEPSEEK,
    calls: 1,
    scope,
    resolution: null,
  }
}

function frontView(units: number, unitLabel: string, resolution: string): ProductCostView {
  return {
    id: 'front',
    title: units === 1 && unitLabel === '张' ? '正面' : '',
    units,
    unitLabel,
    basis: `${resolution} · ${units} ${unitLabel}`,
    lines: [recognize(), still(`生图 ${resolution}`, BANANA, units, resolution)],
  }
}

/** One billed generation. Recognition is shared by the submit and stays off this total. */
function fanoutTask(
  resolution: string,
  note: string,
  image: ProductCostLine,
  promptLabel = '识别',
): ProductCostView {
  return {
    id: 'task',
    title: '',
    units: 1,
    unitLabel: '任务',
    basis: `${resolution} · ${note}`,
    lines: [
      image,
      { ...recognize('order'), label: `${promptLabel} · 整单一次` },
    ],
  }
}

/**
 * Costs the admin compares with the per-call selling price.
 * Replace and replicate are one task: recognition plus that image.
 * Fan-out products enqueue one task per image. Recognition runs once for the submit.
 * 背面 is its own task: GPT 1k, then Banana upscale when the product default is above 1K.
 */
export function productCostViews(code: string, resolution?: string): ProductCostView[] {
  const product = getVertexProduct(code)
  if (!product) return []
  const selected =
    matchProductResolution(code, resolution) ?? product.locks.defaultResolution
  const units = Math.max(1, product.locks.count)
  return productCostViewsAt(code, selected, units)
}

function productCostViewsAt(
  code: string,
  resolution: string,
  units: number,
): ProductCostView[] {

  if (code === VERTEX_REPLACE_CODE || code === VERTEX_REPLICATE_CODE) {
    const rear: ProductCostLine[] = [
      recognize(),
      still('背面 1k', GPT, units, '1k'),
    ]
    if (resolution !== '1K') {
      rear.push(still(`超分 ${resolution}`, BANANA, units, resolution))
    }
    return [
      {
        id: 'front',
        title: '正面',
        units,
        unitLabel: '张',
        basis: `${resolution} · ${units} 张`,
        lines: [recognize(), still(`生图 ${resolution}`, BANANA, units, resolution)],
      },
      {
        id: 'rear',
        title: '背面',
        units,
        unitLabel: '张',
        basis: `${resolution} · ${units} 张`,
        lines: rear,
      },
    ]
  }

  if (code === VERTEX_WHITE_BG_CODE) {
    return [
      fanoutTask(
        resolution,
        '每个角度一个任务',
        still(`生图 ${resolution}`, BANANA, 1, resolution),
      ),
    ]
  }

  if (code === VERTEX_MODEL_WHITE_CODE) {
    return [
      fanoutTask(
        resolution,
        '每个姿态一个任务',
        still(`生图 ${resolution}`, BANANA, 1, resolution),
      ),
    ]
  }

  if (code === VERTEX_BUYER_SHOW_CODE) {
    return [
      fanoutTask(
        resolution,
        '每张一个任务',
        still(`生图 ${resolution}`, BANANA, 1, resolution),
        '提示词',
      ),
    ]
  }

  if (code === VERTEX_MODEL_STUDIO_CODE) {
    return [
      fanoutTask(
        resolution,
        '每张一个任务',
        still(
          `生图 ${resolution}`,
          STUDIO,
          1,
          modelStudioWireResolution(resolution),
        ),
        '提示词',
      ),
    ]
  }

  return [frontView(units, '次', resolution)]
}

export function costCardFromStored(fen: number, tiers: unknown): CostCard {
  const card = priceCardFromStored(fen, tiers)
  return { fen: card.points, tiers: card.tiers }
}

export function presentChannelCost(
  modality: ModelModality,
  capabilities: Record<string, unknown> | null | undefined,
  card: CostCard | null,
): { costSaved: boolean; costFen: number; costTiers: ModelCostTier[] } {
  if (!card) return { costSaved: false, costFen: 0, costTiers: [] }
  const presented = presentChannelPrice(modality, capabilities, {
    points: card.fen,
    tiers: card.tiers,
  })
  return {
    costSaved: true,
    costFen: presented.pricePoints,
    costTiers: presented.priceTiers.map((tier) => ({
      resolution: tier.resolution,
      fen: tier.points,
    })),
  }
}

export function knownModelCost(input: {
  channelId: string
  modelKey: string
  modality: ModelModality
  capabilities: Record<string, unknown> | null | undefined
  card: CostCard | null
}): KnownModelCost {
  const presented = presentChannelCost(
    input.modality,
    input.capabilities,
    input.card,
  )
  const billUnit = billUnitFor(input.modality, input.capabilities)
  const tiers: Record<string, number> = {}
  for (const tier of presented.costTiers) tiers[tier.resolution] = tier.fen
  return {
    channelId: input.channelId,
    modelKey: input.modelKey,
    saved: presented.costSaved,
    billUnit,
    costFen: presented.costFen,
    tiers,
  }
}

function unitFen(model: KnownModelCost, resolution: string | null): number | null {
  if (!model.saved) return null
  if (model.billUnit === 'per_call' || resolution == null) return model.costFen
  const fen = model.tiers[resolution]
  return isPointsAmount(fen) ? fen : null
}

export function priceProductCostView(
  view: ProductCostView,
  models: readonly KnownModelCost[],
): PricedCostView {
  const lines: PricedCostLine[] = view.lines.map((line) => {
    const model = models.find(
      (row) => row.channelId === line.channelId && row.modelKey === line.modelKey,
    )
    const fen = model ? unitFen(model, line.resolution) : null
    const missing = fen == null
    return {
      label: line.label,
      calls: line.calls,
      resolution: line.resolution,
      scope: line.scope,
      unitFen: fen,
      lineFen: missing ? null : fen * line.calls,
      missing,
    }
  })
  const taskLines = lines.filter((line) => line.scope !== 'order')
  const complete = taskLines.length > 0 && taskLines.every((line) => line.lineFen != null)
  const totalFen = complete
    ? taskLines.reduce((sum, line) => sum + (line.lineFen ?? 0), 0)
    : null
  const perUnitFen =
    totalFen == null || view.units < 1
      ? null
      : Math.round(totalFen / view.units)
  return {
    id: view.id,
    title: view.title,
    units: view.units,
    unitLabel: view.unitLabel,
    basis: view.basis,
    lines,
    totalFen,
    perUnitFen,
  }
}

/** Selling-point equivalent of an upstream fen amount. */
export function costFenToPoints(fen: number): number {
  return Math.round((fen * POINTS_PER_YUAN) / 100)
}

export function formatCostYuan(fen: number): string {
  const sign = fen < 0 ? '-' : ''
  const abs = Math.abs(Math.trunc(fen))
  const yuan = Math.floor(abs / 100)
  const rem = abs % 100
  return `${sign}¥${yuan}.${String(rem).padStart(2, '0')}`
}

export function formatCostBesidePrice(fen: number): string {
  return `${formatCostYuan(fen)} · ${costFenToPoints(fen).toLocaleString('zh-CN')} 积分`
}

/** Yuan typed by an operator. At most two decimal places. */
export function yuanInputToFen(raw: string): number | null {
  const text = raw.trim()
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null
  const [whole = '0', frac = ''] = text.split('.')
  const fen = Number(whole) * 100 + Number(frac.padEnd(2, '0'))
  if (!Number.isSafeInteger(fen) || fen < 0) return null
  return fen
}

export function fenToYuanInput(fen: number): string {
  const abs = Math.max(0, Math.trunc(fen))
  const yuan = Math.floor(abs / 100)
  const rem = abs % 100
  return `${yuan}.${String(rem).padStart(2, '0')}`
}

export function preferredCostResolution(
  modality: ModelModality,
  capabilities: Record<string, unknown> | null | undefined,
): string {
  return defaultBillingResolution(modality, capabilities)
}
