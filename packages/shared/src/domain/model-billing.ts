/**
 * Channel-model quote. Pure: capability table + price card + this request.
 * No database and no HTTP. Web estimates and the API reserve call this.
 * Bill unit is derived from the capability table on every call.
 */

import type { BillUnit, ModelModality, ModelPriceTier } from './channels.js'
import {
  defaultImageResolution,
  parseImageCapabilities,
} from './image-capabilities.js'
import {
  defaultVideoResolution,
  parseVideoCapabilities,
  resolveVideoDuration,
  videoDurationRange,
} from './video-capabilities.js'

export type { BillUnit }

export type PriceCard = {
  /** Per-call amount, or the default resolution's unit price. */
  points: number
  /** Resolution token → points. Null when the model bills per call. */
  tiers: Record<string, number> | null
}

export type QuoteRequest = {
  resolution?: string
  /** Positive seconds, or `-1` when the model allows automatic length. */
  durationSec?: number
  /** Image count. Omitted means 1. Ignored for per-call and per-second. */
  count?: number
}

export type ChannelQuoteInput = QuoteRequest & {
  modelId?: string
  channelId?: string
  modelKey?: string
}

export type QuoteSuccess = {
  ok: true
  points: number
  billUnit: BillUnit
  /** Resolution charged, or null for per-call. */
  tier: string | null
  /** Images or seconds. Per-call is 1. */
  quantity: number
  unitPoints: number
}

export type QuoteFailureCode =
  | 'unknown_resolution'
  | 'tier_unpriced'
  | 'duration_required'
  | 'bad_count'

export type QuoteFailure = {
  ok: false
  code: QuoteFailureCode
  message: string
}

export type QuoteOutcome = QuoteSuccess | QuoteFailure

export function isPointsAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

export function billingResolutions(
  modality: ModelModality,
  capabilities: Record<string, unknown> | null | undefined,
): string[] {
  if (modality === 'image') {
    return parseImageCapabilities(capabilities ?? undefined).resolutions ?? []
  }
  if (modality === 'video') {
    return parseVideoCapabilities(capabilities ?? undefined).resolutions ?? []
  }
  return []
}

export function billUnitFor(
  modality: ModelModality,
  capabilities: Record<string, unknown> | null | undefined,
): BillUnit {
  const resolutions = billingResolutions(modality, capabilities)
  if (modality === 'image' && resolutions.length > 0) return 'per_image'
  if (modality === 'video' && resolutions.length > 0) return 'per_second'
  return 'per_call'
}

export function defaultBillingResolution(
  modality: ModelModality,
  capabilities: Record<string, unknown> | null | undefined,
): string {
  if (modality === 'image') {
    return defaultImageResolution(parseImageCapabilities(capabilities ?? undefined))
  }
  if (modality === 'video') {
    return defaultVideoResolution(parseVideoCapabilities(capabilities ?? undefined))
  }
  return ''
}

export function priceCardFromStored(points: number, tiers: unknown): PriceCard {
  const safePoints = isPointsAmount(points) ? points : 0
  if (!tiers || typeof tiers !== 'object' || Array.isArray(tiers)) {
    return { points: safePoints, tiers: null }
  }
  const out: Record<string, number> = {}
  for (const [key, value] of Object.entries(tiers as Record<string, unknown>)) {
    if (!key) continue
    if (isPointsAmount(value)) out[key] = value
  }
  return {
    points: safePoints,
    tiers: Object.keys(out).length > 0 ? out : null,
  }
}

export function priceCardFromTiers(
  points: number,
  tiers: readonly ModelPriceTier[],
): PriceCard {
  return priceCardFromStored(
    points,
    Object.fromEntries(tiers.map((tier) => [tier.resolution, tier.points])),
  )
}

/** Rows the catalog and admin DTO expose. Unpriced resolutions are omitted. */
export function presentChannelPrice(
  modality: ModelModality,
  capabilities: Record<string, unknown> | null | undefined,
  card: PriceCard,
): { billUnit: BillUnit; pricePoints: number; priceTiers: ModelPriceTier[] } {
  const billUnit = billUnitFor(modality, capabilities)
  const resolutions = billingResolutions(modality, capabilities)
  if (billUnit === 'per_call') {
    return {
      billUnit,
      pricePoints: isPointsAmount(card.points) ? card.points : 0,
      priceTiers: [],
    }
  }
  const priceTiers: ModelPriceTier[] = []
  for (const resolution of resolutions) {
    const points = card.tiers?.[resolution]
    if (isPointsAmount(points)) priceTiers.push({ resolution, points })
  }
  const preferred = defaultBillingResolution(modality, capabilities)
  const unit =
    priceTiers.find((tier) => tier.resolution === preferred)?.points ??
    priceTiers[0]?.points ??
    0
  return { billUnit, pricePoints: unit, priceTiers }
}

/**
 * Default row for a newly seeded model. Existing rows are not rewritten.
 * Image `defaultPoints` is copied onto every resolution.
 * Video `defaultPoints` is the per-second rate copied onto every resolution.
 */
export function buildInitialPriceCard(input: {
  modality: ModelModality
  capabilities?: Record<string, unknown> | null
  defaultPoints: number
  defaultTiers?: Record<string, number>
}): { billUnit: BillUnit; points: number; tiers: Record<string, number> | null } {
  const fallback = isPointsAmount(input.defaultPoints) ? input.defaultPoints : 0
  const billUnit = billUnitFor(input.modality, input.capabilities)
  const resolutions = billingResolutions(input.modality, input.capabilities)
  if (billUnit === 'per_call' || resolutions.length === 0) {
    return { billUnit: 'per_call', points: fallback, tiers: null }
  }
  const tiers: Record<string, number> = {}
  for (const resolution of resolutions) {
    const specified = input.defaultTiers?.[resolution]
    tiers[resolution] = isPointsAmount(specified) ? specified : fallback
  }
  const preferred = defaultBillingResolution(input.modality, input.capabilities)
  const points = tiers[preferred] ?? tiers[resolutions[0]!] ?? fallback
  return { billUnit, points, tiers }
}

function fail(code: QuoteFailureCode, message: string): QuoteFailure {
  return { ok: false, code, message }
}

function pickResolution(
  modality: ModelModality,
  capabilities: Record<string, unknown> | null | undefined,
  requested: string | undefined,
): { ok: true; tier: string } | QuoteFailure {
  const list = billingResolutions(modality, capabilities)
  const token = requested?.trim() ?? ''
  if (token) {
    if (!list.includes(token)) {
      return fail('unknown_resolution', '分辨率不在该模型能力表内')
    }
    return { ok: true, tier: token }
  }
  const fallback = defaultBillingResolution(modality, capabilities)
  if (!fallback || !list.includes(fallback)) {
    return fail('unknown_resolution', '分辨率不在该模型能力表内')
  }
  return { ok: true, tier: fallback }
}

function billableVideoSeconds(
  capabilities: Record<string, unknown> | null | undefined,
  durationSec: number | undefined,
): { ok: true; seconds: number } | QuoteFailure {
  const caps = parseVideoCapabilities(capabilities ?? undefined)
  if (durationSec === -1) {
    if (caps.durationAuto !== true) {
      return fail('duration_required', '按秒计费需要参考视频时长')
    }
    const max = videoDurationRange(caps)?.max ?? caps.maxDuration
    if (max == null || max < 1) {
      return fail('duration_required', '按秒计费需要参考视频时长')
    }
    return { ok: true, seconds: max }
  }
  if (durationSec == null || !Number.isFinite(durationSec) || durationSec <= 0) {
    return fail('duration_required', '按秒计费需要参考视频时长')
  }
  if (videoDurationRange(caps)) {
    const snapped = resolveVideoDuration(caps, durationSec)
    if (snapped != null && snapped >= 1) return { ok: true, seconds: snapped }
  }
  return { ok: true, seconds: Math.max(1, Math.round(durationSec)) }
}

export function quoteChannelModel(input: {
  modality: ModelModality
  capabilities: Record<string, unknown> | null | undefined
  card: PriceCard
  request?: QuoteRequest
}): QuoteOutcome {
  const billUnit = billUnitFor(input.modality, input.capabilities)
  if (billUnit === 'per_call') {
    if (!isPointsAmount(input.card.points)) {
      return fail('tier_unpriced', '该模型尚未定价')
    }
    return {
      ok: true,
      points: input.card.points,
      billUnit,
      tier: null,
      quantity: 1,
      unitPoints: input.card.points,
    }
  }

  const picked = pickResolution(
    input.modality,
    input.capabilities,
    input.request?.resolution,
  )
  if (!picked.ok) return picked
  const unitPoints = input.card.tiers?.[picked.tier]
  if (!isPointsAmount(unitPoints)) {
    return fail('tier_unpriced', '该分辨率尚未定价')
  }

  if (billUnit === 'per_image') {
    const count = input.request?.count ?? 1
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 1) {
      return fail('bad_count', '张数须为正整数')
    }
    return {
      ok: true,
      points: unitPoints * count,
      billUnit,
      tier: picked.tier,
      quantity: count,
      unitPoints,
    }
  }

  const seconds = billableVideoSeconds(input.capabilities, input.request?.durationSec)
  if (!seconds.ok) return seconds
  return {
    ok: true,
    points: unitPoints * seconds.seconds,
    billUnit,
    tier: picked.tier,
    quantity: seconds.seconds,
    unitPoints,
  }
}
