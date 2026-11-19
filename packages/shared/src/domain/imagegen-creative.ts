/**
 * Creative imagegen (创意生图) job input — prompt ± reference images.
 * Cap is catalog `maxInputImages`; unknown → 1 (never invent unlimited).
 */

import type { ImageModelCapabilities } from './image-capabilities.js'
import {
  parseSourceLabels,
  type JobSourceLabel,
} from './job-display-name.js'

/** How many stills one 创意生图 submit may ask for. */
export const CREATIVE_OUTPUT_COUNT_MAX = 4 as const

export type CreativeImagegenJobInput = {
  prompt: string
  modelId: string
  aspect?: string
  resolution?: string
  size?: string
  seed?: number
  count?: number
  /** Reference image URLs sent upstream as `image_urls`. */
  refImageUrls: string[]
  /** Aligned with `refImageUrls`. The worker signs from these keys. */
  refImageObjectKeys?: (string | null)[]
  /** Reference images that have a SKU. Display only — workers do not read it. */
  sourceLabels?: JobSourceLabel[]
}

export function clampCreativeOutputCount(
  raw: unknown,
  max: number = CREATIVE_OUTPUT_COUNT_MAX,
): number {
  const ceiling = Math.min(
    CREATIVE_OUTPUT_COUNT_MAX,
    Math.max(1, Math.trunc(max) || CREATIVE_OUTPUT_COUNT_MAX),
  )
  const n =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && raw.trim()
        ? Number(raw)
        : 1
  if (!Number.isInteger(n) || n < 1) return 1
  return Math.min(ceiling, n)
}

/** Stills one creative submit may request for this model. */
export function creativeOutputMax(caps: ImageModelCapabilities): number {
  return clampCreativeOutputCount(
    caps.maxOutputImages ?? CREATIVE_OUTPUT_COUNT_MAX,
    caps.maxOutputImages ?? CREATIVE_OUTPUT_COUNT_MAX,
  )
}

/** Billable stills for one creative submit (per-call model price × N). */
export function creativeBillableCount(input: unknown): number {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return 1
  const bag = input as { expectedOutputCount?: unknown; count?: unknown }
  return clampCreativeOutputCount(bag.expectedOutputCount ?? bag.count)
}

/** UI / create / execute max refs for the selected model. Unknown → 1. */
export function creativeRefMax(caps: ImageModelCapabilities): number {
  return caps.maxInputImages ?? 1
}

export function assertCreativeInputImageBudget(
  urls: readonly string[],
  max: number,
): void {
  const count = urls.length
  if (count > max) {
    throw new Error(
      `参考图合计 ${count} 张，超过当前生图模型上限 ${max} 张，请减少参考图后再试`,
    )
  }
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

function asOptionalUrlList(raw: unknown, field: string): string[] {
  if (raw == null) return []
  if (!Array.isArray(raw)) {
    throw new Error(`${field} must be a string array`)
  }
  return raw
    .filter((u): u is string => typeof u === 'string')
    .map((u) => u.trim())
    .filter(Boolean)
}

/**
 * Validate creative imagegen job input shape (create + adapter).
 * Does not enforce model image budget — callers pass `creativeRefMax` into
 * `assertCreativeInputImageBudget` after resolving catalog capabilities.
 * Legacy `refAssetId` is ignored (FE now sends `refImageUrls`).
 */
export function parseCreativeImagegenJobInput(
  raw: unknown,
): CreativeImagegenJobInput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('creative imagegen input must be an object')
  }
  const o = raw as Record<string, unknown>

  const prompt = typeof o.prompt === 'string' ? o.prompt.trim() : ''
  if (!prompt) {
    throw new Error('请描述你要的画面')
  }

  const modelId = typeof o.modelId === 'string' ? o.modelId.trim() : ''
  if (!modelId) {
    throw new Error('请选择图片模型')
  }

  const refImageUrls = asOptionalUrlList(o.refImageUrls, 'refImageUrls')
  const refImageObjectKeys = optionalObjectKeyList(o.refImageObjectKeys)

  const aspect =
    typeof o.aspect === 'string' && o.aspect.trim()
      ? o.aspect.trim()
      : typeof o.aspectRatio === 'string' && o.aspectRatio.trim()
        ? o.aspectRatio.trim()
        : undefined
  const resolution =
    typeof o.resolution === 'string' && o.resolution.trim()
      ? o.resolution.trim()
      : undefined
  const size =
    typeof o.size === 'string' && o.size.trim() ? o.size.trim() : undefined

  let seed: number | undefined
  if (typeof o.seed === 'number' && Number.isFinite(o.seed)) {
    seed = Math.trunc(o.seed)
  }

  let count: number | undefined
  if (typeof o.count === 'number' && Number.isFinite(o.count)) {
    count = Math.trunc(o.count)
  }

  const sourceLabels = parseSourceLabels(o.sourceLabels)

  return {
    prompt,
    modelId,
    aspect,
    resolution,
    size,
    seed,
    count,
    refImageUrls,
    ...(refImageObjectKeys ? { refImageObjectKeys } : {}),
    ...(sourceLabels ? { sourceLabels } : {}),
  }
}

/**
 * Collect reference image URL strings from a loose job/adapter input bag.
 * Prefers `refImageUrls`; also accepts `imageUrls` / `image_urls`.
 */
export function collectCreativeRefImageUrls(
  raw: Record<string, unknown>,
): string[] {
  const primary = raw.refImageUrls ?? raw.imageUrls ?? raw.image_urls
  if (!Array.isArray(primary)) return []
  return primary
    .filter((u): u is string => typeof u === 'string')
    .map((u) => u.trim())
    .filter(Boolean)
}
