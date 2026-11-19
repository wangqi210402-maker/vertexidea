/**
 * Creative videogen (创意成片) job input — prompt ± reference images.
 * Cap is catalog `maxReferenceImages`; unknown → 1 (never invent unlimited).
 */

import type { VideoModelCapabilities } from './video-capabilities.js'
import {
  parseSourceLabels,
  type JobSourceLabel,
} from './job-display-name.js'

export type CreativeVideogenJobInput = {
  prompt: string
  modelId: string
  aspect?: string
  resolution?: string
  /** Duration in seconds, or `-1` when caps.durationAuto. */
  duration?: number
  generateAudio?: boolean
  /** Reference image URLs sent upstream as image refs. */
  refImageUrls: string[]
  /** Aligned with `refImageUrls`. The worker signs from these keys. */
  refImageObjectKeys?: (string | null)[]
  /** Reference images that have a SKU. Display only — workers do not read it. */
  sourceLabels?: JobSourceLabel[]
}

/** UI / create / execute max refs for the selected video model. Unknown → 1. */
export function creativeVideogenRefMax(caps: VideoModelCapabilities): number {
  return caps.maxReferenceImages ?? 1
}

export function assertCreativeVideogenImageBudget(
  urls: readonly string[],
  max: number,
): void {
  const count = urls.length
  if (count > max) {
    throw new Error(
      `参考图合计 ${count} 张，超过当前视频模型上限 ${max} 张，请减少参考图后再试`,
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

function asOptionalDuration(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined
  const n = Math.trunc(raw)
  if (n === -1 || n > 0) return n
  return undefined
}

/**
 * Validate creative videogen job input shape (create + adapter).
 * Does not enforce model image budget — callers pass `creativeVideogenRefMax`
 * into `assertCreativeVideogenImageBudget` after resolving catalog capabilities.
 */
export function parseCreativeVideogenJobInput(
  raw: unknown,
): CreativeVideogenJobInput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('creative videogen input must be an object')
  }
  const o = raw as Record<string, unknown>

  const prompt = typeof o.prompt === 'string' ? o.prompt.trim() : ''
  if (!prompt) {
    throw new Error('请描述你要的视频')
  }

  const modelId = typeof o.modelId === 'string' ? o.modelId.trim() : ''
  if (!modelId) {
    throw new Error('请选择视频模型')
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

  const duration = asOptionalDuration(o.duration ?? o.durationSec)

  const generateAudio =
    typeof o.generateAudio === 'boolean' ? o.generateAudio : undefined

  const sourceLabels = parseSourceLabels(o.sourceLabels)

  return {
    prompt,
    modelId,
    aspect,
    resolution,
    duration,
    generateAudio,
    refImageUrls,
    ...(refImageObjectKeys ? { refImageObjectKeys } : {}),
    ...(sourceLabels ? { sourceLabels } : {}),
  }
}

/**
 * Collect reference image URL strings from a loose job/adapter input bag.
 * Prefers `refImageUrls`; also accepts `imageUrls` / `image_urls`.
 */
export function collectCreativeVideogenRefImageUrls(
  raw: Record<string, unknown>,
): string[] {
  const primary = raw.refImageUrls ?? raw.imageUrls ?? raw.image_urls
  if (!Array.isArray(primary)) return []
  return primary
    .filter((u): u is string => typeof u === 'string')
    .map((u) => u.trim())
    .filter(Boolean)
}
