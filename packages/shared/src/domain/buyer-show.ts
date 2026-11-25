import { EFFECT_STILL_MAX_INPUT_IMAGES } from './effectgen.js'
import { CAPS_NANO_BANANA_21 } from './image-capability-presets.js'
import {
  parseSourceLabels,
  type JobSourceLabel,
} from './job-display-name.js'

/** Preset chips plus a custom field. Custom stays inside this range. */
export const BUYER_SHOW_COUNT_MIN = 1
export const BUYER_SHOW_COUNT_MAX = 8
export const BUYER_SHOW_COUNT_PRESETS = [1, 2, 3, 4] as const
export const BUYER_SHOW_DEFAULT_COUNT = 4

/** UI default. The worker turns this into 3:4 before the image call. */
export const BUYER_SHOW_DEFAULT_ASPECT = 'auto'
export const BUYER_SHOW_AUTO_ASPECT = '3:4'

export const BUYER_SHOW_ASPECT_RATIOS: readonly string[] =
  CAPS_NANO_BANANA_21.aspectRatios ?? [BUYER_SHOW_DEFAULT_ASPECT, BUYER_SHOW_AUTO_ASPECT]

export const BUYER_SHOW_RESOLUTIONS = ['1K', '2K', '4K'] as const

export type BuyerShowResolution = (typeof BUYER_SHOW_RESOLUTIONS)[number]

/**
 * Job progress stays below this while DeepSeek writes the shot prompts.
 * Shot messages never write a lower value.
 */
export const BUYER_SHOW_GENERATE_PROGRESS = 10

export type BuyerShowThumbView = 'recognize' | 'generate' | 'ready' | 'failed'

export type BuyerShowThumbOutput = {
  id: string
  url?: string | null
  meta?: Record<string, unknown> | null
}

export type BuyerShowJobInput = {
  feature: 'buyer-show'
  /** Same shoe, one or more angles. 图1 of this list is the first product image. */
  productImageUrls: string[]
  productImageObjectKeys?: (string | null)[]
  modelImageUrl?: string
  modelImageObjectKey?: string
  garmentImageUrl?: string
  garmentImageObjectKey?: string
  backgroundImageUrl?: string
  backgroundImageObjectKey?: string
  /** 1–8. Each still is a different buyer-show frame. */
  count: number
  /** `auto` or a ratio from the still model's capability table. */
  aspectRatio: string
  resolution: BuyerShowResolution
  userPrompt?: string
  /** Product images that have a SKU. Display only — workers do not read it. */
  sourceLabels?: JobSourceLabel[]
}

const ASPECT_SET = new Set(BUYER_SHOW_ASPECT_RATIOS)

export function buyerShowAspectLabel(value: string): string {
  return value === BUYER_SHOW_DEFAULT_ASPECT ? '自动' : value
}

/** What the image model receives. Auto is the buyer-show 3:4 frame. */
export function buyerShowWireAspect(aspectRatio: string): string {
  const value = aspectRatio.trim()
  if (!value || value === BUYER_SHOW_DEFAULT_ASPECT) return BUYER_SHOW_AUTO_ASPECT
  return value
}

/** Shot ids are 1-based positions in this submission. */
export function buyerShowShotIds(count: number): string[] {
  return Array.from({ length: count }, (_, index) => String(index + 1))
}

export function buyerShowThumbViews(args: {
  status: string
  progress: number
  shots: readonly string[]
  outputs: readonly BuyerShowThumbOutput[]
}): { shot: string; view: BuyerShowThumbView; outputId: string | null }[] {
  const abnormal = args.status === 'failed' || args.status === 'cancelled'
  const finished = args.status === 'succeeded' || args.status === 'archived'
  const generating =
    Number.isFinite(args.progress) &&
    args.progress >= BUYER_SHOW_GENERATE_PROGRESS
  return args.shots.map((shot) => {
    const output = args.outputs.find((item) => item.meta?.shot === shot)
    const hasUrl = Boolean(output?.url)
    if (abnormal) return { shot, view: 'failed', outputId: null }
    if (hasUrl && output) return { shot, view: 'ready', outputId: output.id }
    if (finished) return { shot, view: 'failed', outputId: null }
    return {
      shot,
      view: generating ? 'generate' : 'recognize',
      outputId: null,
    }
  })
}

/** Missing count stays at 4. An explicit value outside 1–8 is rejected. */
export function buyerShowCount(raw?: unknown): number {
  const source =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as { count?: unknown }).count
      : raw
  if (source == null || source === '') return BUYER_SHOW_DEFAULT_COUNT
  const value = typeof source === 'number' ? source : Number(String(source).trim())
  if (
    !Number.isInteger(value) ||
    value < BUYER_SHOW_COUNT_MIN ||
    value > BUYER_SHOW_COUNT_MAX
  ) {
    throw new Error('种草素材张数仅支持 1–8')
  }
  return value
}

/** One still per chosen count. Invalid rows must not quote zero. */
export function buyerShowBillableCount(input?: unknown): number {
  return buyerShowCount(input)
}

function asUrlList(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    throw new Error('商品图必须是图片地址列表')
  }
  return raw
    .filter((u): u is string => typeof u === 'string')
    .map((u) => u.trim())
    .filter(Boolean)
}

function optionalObjectKey(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  return trimmed || undefined
}

function optionalObjectKeyList(
  raw: unknown,
): (string | null)[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined
  return raw.map((item) => {
    if (typeof item !== 'string') return null
    const trimmed = item.trim()
    return trimmed || null
  })
}

function optionalUrl(raw: unknown, label: string): string | undefined {
  if (raw == null || raw === '') return undefined
  if (typeof raw !== 'string') throw new Error(`${label}地址无效`)
  const url = raw.trim()
  return url || undefined
}

function normalizeResolution(raw: unknown): BuyerShowResolution {
  if (raw == null || raw === '') return '2K'
  const value = String(raw).trim().toUpperCase()
  if (value === '1K' || value === '2K' || value === '4K') return value
  throw new Error('种草素材清晰度仅支持 1K / 2K / 4K')
}

function normalizeAspect(raw: unknown): string {
  if (raw == null || raw === '') return BUYER_SHOW_DEFAULT_ASPECT
  const value = String(raw).trim()
  if (!value || value.toLowerCase() === BUYER_SHOW_DEFAULT_ASPECT) {
    return BUYER_SHOW_DEFAULT_ASPECT
  }
  if (!ASPECT_SET.has(value)) {
    throw new Error('种草素材画幅不在当前生图模型支持的比例里')
  }
  return value
}

/**
 * Validate buyer-show job input (create + worker).
 * Does not call recognition or upstream APIs.
 */
export function parseBuyerShowJobInput(raw: unknown): BuyerShowJobInput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('种草素材参数无效')
  }
  const o = raw as Record<string, unknown>
  if (o.feature != null && o.feature !== 'buyer-show') {
    throw new Error('种草素材 feature 必须是 buyer-show')
  }

  const productImageUrls = asUrlList(o.productImageUrls ?? o.imageUrls)
  if (productImageUrls.length < 1) {
    throw new Error('请至少选择一张商品图')
  }
  const modelImageUrl = optionalUrl(o.modelImageUrl, '模特图')
  const garmentImageUrl = optionalUrl(o.garmentImageUrl, '服装图')
  const backgroundImageUrl = optionalUrl(o.backgroundImageUrl, '场景图')
  const refCount =
    productImageUrls.length +
    (modelImageUrl ? 1 : 0) +
    (garmentImageUrl ? 1 : 0) +
    (backgroundImageUrl ? 1 : 0)
  if (refCount > EFFECT_STILL_MAX_INPUT_IMAGES) {
    throw new Error(
      `参考图合计 ${refCount} 张，超过当前生图模型上限 ${EFFECT_STILL_MAX_INPUT_IMAGES} 张，请减少后再试`,
    )
  }

  const userPromptRaw =
    typeof o.userPrompt === 'string'
      ? o.userPrompt
      : typeof o.prompt === 'string'
        ? o.prompt
        : ''
  const sourceLabels = parseSourceLabels(o.sourceLabels)
  const productImageObjectKeys = optionalObjectKeyList(o.productImageObjectKeys)
  const modelImageObjectKey = optionalObjectKey(o.modelImageObjectKey)
  const garmentImageObjectKey = optionalObjectKey(o.garmentImageObjectKey)
  const backgroundImageObjectKey = optionalObjectKey(o.backgroundImageObjectKey)

  return {
    feature: 'buyer-show',
    productImageUrls,
    ...(productImageObjectKeys ? { productImageObjectKeys } : {}),
    modelImageUrl,
    ...(modelImageObjectKey ? { modelImageObjectKey } : {}),
    garmentImageUrl,
    ...(garmentImageObjectKey ? { garmentImageObjectKey } : {}),
    backgroundImageUrl,
    ...(backgroundImageObjectKey ? { backgroundImageObjectKey } : {}),
    count: buyerShowCount(o),
    aspectRatio: normalizeAspect(o.aspectRatio ?? o.aspect),
    resolution: normalizeResolution(o.resolution),
    userPrompt: userPromptRaw.trim() || undefined,
    ...(sourceLabels ? { sourceLabels } : {}),
  }
}
