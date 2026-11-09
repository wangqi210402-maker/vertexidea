/**
 * Effectgen (效果图) job input — backend pipeline only.
 * Create path must not run recognition; worker does DeepSeek → Banana.
 */

export type EffectgenResolution = '1K' | '2K' | '4K'

export type EffectgenFeatureId = 'effect' | 'boots'

/** Single swap unit: one effect canvas + one or more product shoe refs. */
export type EffectgenJobInput = {
  /** Feature within module effectgen. Default `effect`. */
  feature?: EffectgenFeatureId
  /**
   * Effect canvas URLs (https or data:). Exactly one required for `effect`.
   * Prefer public/presigned URLs; DeepSeek rejects very long https URLs.
   */
  effectImageUrls: string[]
  /** Product shoe identity refs (图2…). At least one. */
  productImageUrls: string[]
  /** Optional logo URLs (appended last for generate). */
  logoImageUrls?: string[]
  /** Boots only: shaft-height size refs. */
  sizeImageUrls?: string[]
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
  /** Dev: skip DeepSeek and use a fixed prompt (no live recognition). */
  skipRecognition?: boolean
  /**
   * Dev/test: force VIEW branch after recognition (or with skipRecognition).
   * Production clients should omit — live joint recognition decides VIEW.
   */
  forceView?: 'rear' | 'other'
}

export const EFFECT_STILL_SWAP_MODEL_KEY = 'gemini-nano-banana-2.1' as const
export const EFFECT_REAR_SWAP_MODEL_KEY = 'gpt-image-2.5-sunburst' as const

export function normalizeEffectgenResolution(
  raw?: string | null,
): EffectgenResolution {
  const value = (raw ?? '2K').trim().toUpperCase()
  if (value === '1K' || value === '2K' || value === '4K') return value
  throw new Error('效果图清晰度仅支持 1K / 2K / 4K')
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
  const productImageUrls = asUrlList(o.productImageUrls, 'productImageUrls')
  const logoImageUrls =
    o.logoImageUrls == null
      ? undefined
      : asUrlList(o.logoImageUrls, 'logoImageUrls')
  const sizeImageUrls =
    o.sizeImageUrls == null
      ? undefined
      : asUrlList(o.sizeImageUrls, 'sizeImageUrls')

  if (feature === 'effect') {
    if (effectImageUrls.length !== 1) {
      throw new Error('效果换鞋必须恰好有一张效果图')
    }
    if (productImageUrls.length < 1) {
      throw new Error('效果换鞋缺少商品图')
    }
  }

  const resolution =
    o.resolution == null
      ? undefined
      : normalizeEffectgenResolution(
          typeof o.resolution === 'string' ? o.resolution : String(o.resolution),
        )

  return {
    feature,
    effectImageUrls,
    productImageUrls,
    logoImageUrls,
    sizeImageUrls,
    resolution,
    ratio: typeof o.ratio === 'string' ? o.ratio : undefined,
    modelId: typeof o.modelId === 'string' ? o.modelId : undefined,
    modelKey: typeof o.modelKey === 'string' ? o.modelKey : undefined,
    channelId: typeof o.channelId === 'string' ? o.channelId : undefined,
    providerKey: typeof o.providerKey === 'string' ? o.providerKey : undefined,
    skipRecognition: o.skipRecognition === true,
    forceView:
      o.forceView === 'rear' || o.forceView === 'other'
        ? o.forceView
        : undefined,
  }
}
