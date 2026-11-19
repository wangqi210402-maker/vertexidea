/**
 * Effectgen (效果图) job input — backend pipeline only.
 * Create path must not run recognition; worker does DeepSeek → Banana.
 */

import {
  CAPS_GPT_IMAGE_25,
  CAPS_NANO_BANANA_21,
} from './image-capability-presets.js'
import { maxEffectgenInputImages } from './image-capabilities.js'
import {
  parseSourceLabels,
  type JobSourceLabel,
} from './job-display-name.js'

export type EffectgenResolution = '1K' | '2K' | '4K'

export type EffectgenFeatureId = 'effect' | 'boots'

/**
 * 换装模式 — UI「换鞋 / 智能替换 / 组合商品替换」。
 * - shoes: 仅换鞋（默认）
 * - smart: 识图区分鞋/衣服/背景，一并替换
 * - combo: 效果图多双鞋，多商品图绑定位置
 */
export type EffectgenSwapMode = 'shoes' | 'smart' | 'combo'

/** One effect canvas plus the reference slots that should be replaced. */
export type EffectgenJobInput = {
  /** Feature within module effectgen. Default `effect`. */
  feature?: EffectgenFeatureId
  /**
   * Effect canvas URLs (https or data:). Exactly one required for `effect`.
   * Prefer public/presigned URLs; DeepSeek rejects very long https URLs.
   */
  effectImageUrls: string[]
  /** Shoe / product refs. Optional when another reference slot is present. */
  productImageUrls: string[]
  /** Person refs. Present means replace the person in the effect image. */
  modelImageUrls?: string[]
  /** Clothing refs. Present means replace visible garments. */
  garmentImageUrls?: string[]
  /** Scene refs. Present means replace the background. */
  backgroundImageUrls?: string[]
  /** Optional logo URLs (appended last for generate). */
  logoImageUrls?: string[]
  /** Boots only: shaft-height size refs. */
  sizeImageUrls?: string[]
  /**
   * Durable object-store keys aligned with the matching `*Urls` arrays.
   * The worker signs a fresh upstream URL from these keys. The `*Urls`
   * values are the preview links captured at submit time.
   */
  effectImageObjectKeys?: (string | null)[]
  productImageObjectKeys?: (string | null)[]
  modelImageObjectKeys?: (string | null)[]
  garmentImageObjectKeys?: (string | null)[]
  backgroundImageObjectKeys?: (string | null)[]
  logoImageObjectKeys?: (string | null)[]
  sizeImageObjectKeys?: (string | null)[]
  /** How many stills to generate. Default 1, max 4. */
  count?: number
  /** Output clarity. Default 2K. */
  resolution?: EffectgenResolution | string
  /** Aspect / `auto` (follow effect). Default `auto`. */
  ratio?: string
  /** Banana / GPT catalog modelId (optional — pipeline defaults modelKey). */
  modelId?: string
  /** Override channel model key (e.g. gemini-nano-banana-2.1). */
  modelKey?: string
  channelId?: string
  providerKey?: string
  /** 换装模式. Default `shoes`. */
  swapMode?: EffectgenSwapMode
  /**
   * Optional user guidance for DeepSeek joint recognition.
   * Blank / omitted → default replace flow; non-empty is injected as 【用户补充需求】.
   * No app-side length cap — bounded by DeepSeek single-request input limits.
   */
  userPrompt?: string
  /** Dev: skip DeepSeek and use a fixed prompt (no live recognition). */
  skipRecognition?: boolean
  /**
   * Product images that have a SKU. Display only — workers do not read it.
   * Brand is the product-library brand (`products.category`).
   */
  sourceLabels?: JobSourceLabel[]
  /**
   * Dev/test: force VIEW branch after recognition (or with skipRecognition).
   * Production clients should omit — live joint recognition decides VIEW.
   */
  forceView?: 'rear' | 'other'
}

export const EFFECT_STILL_SWAP_MODEL_KEY = 'gemini-nano-banana-2.1' as const
export const EFFECT_REAR_SWAP_MODEL_KEY = 'gpt-image-2.5-sunburst' as const

/** Documented Banana still-path max images (effect + products + logos). */
export const EFFECT_STILL_MAX_INPUT_IMAGES =
  maxEffectgenInputImages(CAPS_NANO_BANANA_21) ?? 14

/** Documented GPT rear-path max images. */
export const EFFECT_REAR_MAX_INPUT_IMAGES =
  maxEffectgenInputImages(CAPS_GPT_IMAGE_25) ?? 16

/** How many stills one 顶点替换 submit may ask for. Fixed at 1. */
export const EFFECT_OUTPUT_COUNT_MAX = 1

export function clampEffectgenOutputCount(raw: unknown): number {
  const n =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && raw.trim()
        ? Number(raw)
        : 1
  if (!Number.isInteger(n) || n < 1) return 1
  return Math.min(EFFECT_OUTPUT_COUNT_MAX, n)
}

export function effectReplaceBillableCount(input: unknown): number {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return 1
  const bag = input as { expectedOutputCount?: unknown; count?: unknown }
  return clampEffectgenOutputCount(bag.expectedOutputCount ?? bag.count)
}

export function normalizeEffectgenResolution(
  raw?: string | null,
): EffectgenResolution {
  const value = (raw ?? '2K').trim().toUpperCase()
  if (value === '1K' || value === '2K' || value === '4K') return value
  throw new Error('效果图清晰度仅支持 1K / 2K / 4K')
}

export function normalizeEffectgenSwapMode(
  raw?: string | null,
): EffectgenSwapMode {
  if (raw == null || raw === '') return 'shoes'
  if (raw === 'shoes' || raw === 'smart' || raw === 'combo') return raw
  throw new Error('换装模式仅支持 换鞋 / 智能替换 / 组合商品替换')
}

/** Total images sent to the generate model for this input. */
export function countEffectgenInputImages(input: EffectgenJobInput): number {
  return (
    input.effectImageUrls.length +
    input.productImageUrls.length +
    (input.modelImageUrls?.length ?? 0) +
    (input.garmentImageUrls?.length ?? 0) +
    (input.backgroundImageUrls?.length ?? 0) +
    (input.logoImageUrls?.length ?? 0)
  )
}

/**
 * Max images allowed for the model that will run this input.
 * Still (Banana) by default; rear GPT when forceView=rear (worker may also
 * upgrade after recognition — create path gates on the stricter still cap).
 */
export function maxInputImagesForEffectgen(
  input: Pick<EffectgenJobInput, 'forceView' | 'modelKey'>,
): number {
  if (
    input.forceView === 'rear' ||
    input.modelKey === EFFECT_REAR_SWAP_MODEL_KEY
  ) {
    return EFFECT_REAR_MAX_INPUT_IMAGES
  }
  return EFFECT_STILL_MAX_INPUT_IMAGES
}

export function assertEffectgenInputImageBudget(
  input: EffectgenJobInput,
): void {
  const count = countEffectgenInputImages(input)
  const max = maxInputImagesForEffectgen(input)
  if (count > max) {
    throw new Error(
      `参考图合计 ${count} 张，超过当前生图模型上限 ${max} 张，请减少商品图后再试`,
    )
  }
}

function parseEffectgenOutputCount(raw: unknown): number {
  if (raw == null || raw === '') return 1
  const n = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isInteger(n) || n < 1 || n > EFFECT_OUTPUT_COUNT_MAX) {
    throw new Error('替换张数仅支持 1 张')
  }
  return n
}

function optionalUrlList(raw: unknown, field: string): string[] | undefined {
  if (raw == null) return undefined
  const urls = asUrlList(raw, field)
  return urls.length > 0 ? urls : undefined
}

function asUrlList(raw: unknown, field: string): string[] {
  if (!Array.isArray(raw)) {
    throw new Error(`${field} must be a string array`)
  }
  const urls = raw
    .filter((u): u is string => typeof u === 'string')
    .map((u) => u.trim())
    .filter(Boolean)
  return urls
}

/** Optional parallel objectKey list (null holes allowed; length need not match urls). */
function optionalObjectKeyList(
  raw: unknown,
): (string | null)[] | undefined {
  if (raw == null) return undefined
  if (!Array.isArray(raw)) return undefined
  const keys = raw.map((k) => {
    if (typeof k !== 'string') return null
    const t = k.trim()
    return t || null
  })
  return keys.length > 0 ? keys : undefined
}

export type EffectgenDetailSlotRole =
  | 'effect'
  | 'product'
  | 'model'
  | 'garment'
  | 'background'
  | 'logo'
  | 'size'

export type EffectgenDetailSlot = {
  role: EffectgenDetailSlotRole
  /** UI label aligned with composer attach strip. */
  label: string
  urls: string[]
  /** Same order as `urls`; null when key was not persisted. */
  objectKeys: (string | null)[]
}

function alignObjectKeys(
  urls: string[],
  keys: (string | null)[] | undefined,
): (string | null)[] {
  return urls.map((_, i) => {
    const k = keys?.[i]
    return typeof k === 'string' && k.trim() ? k.trim() : null
  })
}

/**
 * Ordered compare-dialog slots for effectgen replace (effect-first).
 * Empty URL slots are omitted. Authority for labels/order — not web-local lists.
 */
export function listEffectgenDetailSlots(
  input: EffectgenJobInput,
): EffectgenDetailSlot[] {
  const slots: EffectgenDetailSlot[] = []
  const push = (
    role: EffectgenDetailSlotRole,
    label: string,
    urls: string[] | undefined,
    keys: (string | null)[] | undefined,
  ) => {
    const clean = (urls ?? []).map((u) => u.trim()).filter(Boolean)
    if (clean.length === 0) return
    slots.push({
      role,
      label,
      urls: clean,
      objectKeys: alignObjectKeys(clean, keys),
    })
  }

  push('effect', '效果图', input.effectImageUrls, input.effectImageObjectKeys)
  push('product', '商品', input.productImageUrls, input.productImageObjectKeys)
  push('model', '模特', input.modelImageUrls, input.modelImageObjectKeys)
  push('garment', '服装', input.garmentImageUrls, input.garmentImageObjectKeys)
  push(
    'background',
    '场景',
    input.backgroundImageUrls,
    input.backgroundImageObjectKeys,
  )
  push('logo', 'Logo', input.logoImageUrls, input.logoImageObjectKeys)
  if (input.feature === 'boots') {
    push('size', '尺码', input.sizeImageUrls, input.sizeImageObjectKeys)
  }
  return slots
}

/**
 * Validate effectgen job input shape (create + worker).
 * Does not call recognition or upstream APIs.
 */
export function parseEffectgenJobInput(raw: unknown): EffectgenJobInput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('effectgen input must be an object')
  }
  const o = raw as Record<string, unknown>
  const featureRaw = o.feature
  const feature: EffectgenFeatureId =
    featureRaw === 'boots'
      ? 'boots'
      : featureRaw === 'effect' || featureRaw == null
        ? 'effect'
        : (() => {
            throw new Error('effectgen feature must be effect or boots')
          })()

  const effectImageUrls = asUrlList(o.effectImageUrls, 'effectImageUrls')
  const productImageUrls =
    o.productImageUrls == null
      ? []
      : asUrlList(o.productImageUrls, 'productImageUrls')
  const modelImageUrls = optionalUrlList(o.modelImageUrls, 'modelImageUrls')
  const garmentImageUrls = optionalUrlList(
    o.garmentImageUrls,
    'garmentImageUrls',
  )
  const backgroundImageUrls = optionalUrlList(
    o.backgroundImageUrls,
    'backgroundImageUrls',
  )
  const logoImageUrls =
    o.logoImageUrls == null
      ? undefined
      : asUrlList(o.logoImageUrls, 'logoImageUrls')
  const sizeImageUrls =
    o.sizeImageUrls == null
      ? undefined
      : asUrlList(o.sizeImageUrls, 'sizeImageUrls')

  const effectImageObjectKeys = optionalObjectKeyList(o.effectImageObjectKeys)
  const productImageObjectKeys = optionalObjectKeyList(o.productImageObjectKeys)
  const modelImageObjectKeys = optionalObjectKeyList(o.modelImageObjectKeys)
  const garmentImageObjectKeys = optionalObjectKeyList(o.garmentImageObjectKeys)
  const backgroundImageObjectKeys = optionalObjectKeyList(
    o.backgroundImageObjectKeys,
  )
  const logoImageObjectKeys = optionalObjectKeyList(o.logoImageObjectKeys)
  const sizeImageObjectKeys = optionalObjectKeyList(o.sizeImageObjectKeys)

  const swapMode = normalizeEffectgenSwapMode(
    typeof o.swapMode === 'string' ? o.swapMode : null,
  )

  if (feature === 'effect') {
    if (effectImageUrls.length !== 1) {
      throw new Error('效果换鞋必须恰好有一张效果图')
    }
    const referenceCount =
      productImageUrls.length +
      (modelImageUrls?.length ?? 0) +
      (garmentImageUrls?.length ?? 0) +
      (backgroundImageUrls?.length ?? 0)
    if (referenceCount < 1) {
      throw new Error('请至少上传一张商品图、模特图、服装图或场景图')
    }
    if (swapMode === 'combo' && productImageUrls.length < 2) {
      throw new Error('组合商品替换至少需要两张商品图')
    }
  }

  const count = parseEffectgenOutputCount(o.count ?? o.n)

  const resolution =
    o.resolution == null
      ? undefined
      : normalizeEffectgenResolution(
          typeof o.resolution === 'string' ? o.resolution : String(o.resolution),
        )

  const userPromptRaw =
    typeof o.userPrompt === 'string'
      ? o.userPrompt
      : typeof o.prompt === 'string'
        ? o.prompt
        : ''
  const userPrompt = userPromptRaw.trim() || undefined
  const sourceLabels = parseSourceLabels(o.sourceLabels)

  const parsed: EffectgenJobInput = {
    feature,
    effectImageUrls,
    productImageUrls,
    modelImageUrls,
    garmentImageUrls,
    backgroundImageUrls,
    logoImageUrls,
    sizeImageUrls,
    ...(effectImageObjectKeys ? { effectImageObjectKeys } : {}),
    ...(productImageObjectKeys ? { productImageObjectKeys } : {}),
    ...(modelImageObjectKeys ? { modelImageObjectKeys } : {}),
    ...(garmentImageObjectKeys ? { garmentImageObjectKeys } : {}),
    ...(backgroundImageObjectKeys ? { backgroundImageObjectKeys } : {}),
    ...(logoImageObjectKeys ? { logoImageObjectKeys } : {}),
    ...(sizeImageObjectKeys ? { sizeImageObjectKeys } : {}),
    count,
    resolution,
    ratio: typeof o.ratio === 'string' ? o.ratio : undefined,
    modelId: typeof o.modelId === 'string' ? o.modelId : undefined,
    modelKey: typeof o.modelKey === 'string' ? o.modelKey : undefined,
    channelId: typeof o.channelId === 'string' ? o.channelId : undefined,
    providerKey: typeof o.providerKey === 'string' ? o.providerKey : undefined,
    swapMode,
    userPrompt,
    skipRecognition: o.skipRecognition === true,
    ...(sourceLabels ? { sourceLabels } : {}),
    forceView:
      o.forceView === 'rear' || o.forceView === 'other'
        ? o.forceView
        : undefined,
  }

  assertEffectgenInputImageBudget(parsed)
  return parsed
}
