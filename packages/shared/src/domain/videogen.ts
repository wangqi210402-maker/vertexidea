/**
 * Videogen shoe-swap job input — reverse (Gemini) → multimodal video render.
 * Create validates shape only; worker runs understand + generate.
 */

import {
  parseSourceLabels,
  type JobSourceLabel,
} from './job-display-name.js'

export const VIDEOGEN_MODES = [
  'shoe',
  'shoe_face',
  'shoe_apparel',
  'shoe_apparel_face',
  'smart',
] as const

export type VideogenMode = (typeof VIDEOGEN_MODES)[number]

export type VideogenJobInput = {
  mode: VideogenMode
  /** Routable video catalog model id (Wan / Seedance). */
  modelId: string
  /** Shoe refs (https or data:). Required except smart mode. */
  shoeImageUrls: string[]
  shoeImageObjectKeys?: (string | null)[]
  /** Apparel refs when mode includes clothing, or when smart uploaded them. */
  apparelImageUrls?: string[]
  apparelImageObjectKeys?: (string | null)[]
  /** Face refs when mode includes face (https for reverse; Seedance may swap to asset://). */
  faceImageUrls?: string[]
  faceImageObjectKeys?: (string | null)[]
  /**
   * Model-library slots for face refs. Required when mode needs face —
   * Seedance ensure uses these; local upload bypass is rejected.
   */
  faceLibrarySlots?: Array<{ modelId: string; slotId: string }>
  /** Scene stills. Smart mode replaces the background when these are present. */
  backgroundImageUrls?: string[]
  backgroundImageObjectKeys?: (string | null)[]
  /** Reference template video URL. */
  videoUrl: string
  videoObjectKey?: string
  /** Optional user needs — fed to Gemini user message, not required. */
  userPrompt?: string
  aspect?: string
  resolution?: string
  /**
   * Client-measured reference length in seconds (rounded).
   * Set from `referenceDurationMs` when that measurement is present;
   * otherwise a legacy seconds field. The worker prefers ffprobe.
   */
  duration?: number
  /**
   * HTMLMediaElement duration of the reference video, in milliseconds.
   * Authoritative client measurement — a duration picker is ignored when set.
   */
  referenceDurationMs?: number
  generateAudio?: boolean
  /** Optional audit ids from SPA asset picker. */
  shoeAssetIds?: string[]
  apparelAssetIds?: string[]
  faceAssetIds?: string[]
  backgroundAssetIds?: string[]
  videoAssetId?: string
  /** Shoe images that have a SKU. Display only — workers do not read it. */
  sourceLabels?: JobSourceLabel[]
}

export type VideogenReverseResult = {
  name: string
  prompt: string
  needsDialogue: boolean
  generateAudio: boolean
}

export function isVideogenMode(value: unknown): value is VideogenMode {
  return (
    typeof value === 'string' &&
    (VIDEOGEN_MODES as readonly string[]).includes(value)
  )
}

export function videogenNeedsApparel(mode: VideogenMode): boolean {
  return mode === 'shoe_apparel' || mode === 'shoe_apparel_face'
}

export function videogenNeedsFace(mode: VideogenMode): boolean {
  return mode === 'shoe_face' || mode === 'shoe_apparel_face'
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

function asUrlList(raw: unknown, field: string): string[] {
  if (raw == null) return []
  if (!Array.isArray(raw)) {
    throw new Error(`${field} must be a string array`)
  }
  return raw
    .filter((u): u is string => typeof u === 'string')
    .map((u) => u.trim())
    .filter(Boolean)
}

function positiveFinite(raw: unknown): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return undefined
  return raw
}

/**
 * Integer seconds for the reference clip.
 * Rounds to the nearest second, minimum 1.
 * Clamps down only when `maxSec` is a finite model maximum ≥ 1.
 * Does not snap to duration presets or a default length.
 */
export function resolveVideogenReferenceDurationSec(
  measuredSec: number,
  maxSec?: number | null,
): number {
  if (
    typeof measuredSec !== 'number' ||
    !Number.isFinite(measuredSec) ||
    measuredSec <= 0
  ) {
    throw new Error('参考视频时长无效')
  }
  let sec = Math.max(1, Math.round(measuredSec))
  if (
    typeof maxSec === 'number' &&
    Number.isFinite(maxSec) &&
    maxSec >= 1 &&
    sec > maxSec
  ) {
    sec = Math.trunc(maxSec)
  }
  return sec
}

function asOptionalIdList(raw: unknown): string[] | undefined {
  if (raw == null) return undefined
  if (!Array.isArray(raw)) return undefined
  const ids = raw
    .filter((u): u is string => typeof u === 'string')
    .map((u) => u.trim())
    .filter(Boolean)
  return ids.length > 0 ? ids : undefined
}

/**
 * Validate videogen job input (create + worker).
 * Does not call Gemini or upstream video APIs.
 */
export function parseVideogenJobInput(raw: unknown): VideogenJobInput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('videogen input must be an object')
  }
  const o = raw as Record<string, unknown>

  if (!isVideogenMode(o.mode)) {
    throw new Error(
      'videogen mode 无效（换鞋 / 换鞋换脸 / 换鞋换服装 / 换鞋换服装换脸 / 智能替换）',
    )
  }
  const mode = o.mode
  const smart = mode === 'smart'

  const modelId = typeof o.modelId === 'string' ? o.modelId.trim() : ''
  if (!modelId) throw new Error('请选择视频模型')

  const shoeImageUrls = asUrlList(o.shoeImageUrls, 'shoeImageUrls')
  const apparelImageUrls = asUrlList(o.apparelImageUrls, 'apparelImageUrls')
  const faceImageUrls = asUrlList(o.faceImageUrls, 'faceImageUrls')
  const backgroundImageUrls = asUrlList(
    o.backgroundImageUrls,
    'backgroundImageUrls',
  )
  if (!smart && shoeImageUrls.length < 1) {
    throw new Error('请至少上传一张鞋子图')
  }
  if (
    smart &&
    shoeImageUrls.length +
      apparelImageUrls.length +
      faceImageUrls.length +
      backgroundImageUrls.length <
      1
  ) {
    throw new Error('请至少上传鞋子、模特、服装、场景中的一类')
  }

  if (videogenNeedsApparel(mode) && apparelImageUrls.length < 1) {
    throw new Error('当前模式需要至少一张衣服图')
  }
  if (videogenNeedsFace(mode) && faceImageUrls.length < 1) {
    throw new Error('当前模式需要至少一张人脸图（从模特库选择）')
  }

  const faceLibrarySlotsRaw = o.faceLibrarySlots
  let faceLibrarySlots: VideogenJobInput['faceLibrarySlots']
  if (Array.isArray(faceLibrarySlotsRaw)) {
    const slots = faceLibrarySlotsRaw
      .map((row) => {
        if (!row || typeof row !== 'object' || Array.isArray(row)) return null
        const r = row as Record<string, unknown>
        const modelId =
          typeof r.modelId === 'string' ? r.modelId.trim() : ''
        const slotId = typeof r.slotId === 'string' ? r.slotId.trim() : ''
        if (!modelId || !slotId) return null
        return { modelId, slotId }
      })
      .filter((x): x is { modelId: string; slotId: string } => Boolean(x))
    faceLibrarySlots = slots.length > 0 ? slots : undefined
  }
  if (videogenNeedsFace(mode) && (!faceLibrarySlots || faceLibrarySlots.length < 1)) {
    throw new Error('人脸必须从模特库选择')
  }

  const videoUrl =
    typeof o.videoUrl === 'string'
      ? o.videoUrl.trim()
      : typeof o.video_url === 'string'
        ? o.video_url.trim()
        : ''
  if (!videoUrl) throw new Error('请上传参考视频')

  const userPromptRaw =
    typeof o.userPrompt === 'string'
      ? o.userPrompt
      : typeof o.prompt === 'string'
        ? o.prompt
        : ''
  const userPrompt = userPromptRaw.trim() || undefined

  const referenceDurationMs = positiveFinite(o.referenceDurationMs)
  const legacySec = positiveFinite(o.duration ?? o.durationSec)
  let duration: number | undefined
  if (referenceDurationMs != null) {
    duration = resolveVideogenReferenceDurationSec(referenceDurationMs / 1000)
  } else if (legacySec != null) {
    duration = resolveVideogenReferenceDurationSec(legacySec)
  }

  const sourceLabels = parseSourceLabels(o.sourceLabels)
  const shoeImageObjectKeys = optionalObjectKeyList(o.shoeImageObjectKeys)
  const apparelImageObjectKeys = optionalObjectKeyList(o.apparelImageObjectKeys)
  const faceImageObjectKeys = optionalObjectKeyList(o.faceImageObjectKeys)
  const backgroundImageObjectKeys = optionalObjectKeyList(
    o.backgroundImageObjectKeys,
  )
  const videoObjectKey =
    typeof o.videoObjectKey === 'string' && o.videoObjectKey.trim()
      ? o.videoObjectKey.trim()
      : undefined

  return {
    mode,
    modelId,
    shoeImageUrls,
    ...(shoeImageObjectKeys ? { shoeImageObjectKeys } : {}),
    apparelImageUrls:
      apparelImageUrls.length > 0 ? apparelImageUrls : undefined,
    ...(apparelImageUrls.length > 0 && apparelImageObjectKeys
      ? { apparelImageObjectKeys }
      : {}),
    faceImageUrls: faceImageUrls.length > 0 ? faceImageUrls : undefined,
    ...(faceImageUrls.length > 0 && faceImageObjectKeys
      ? { faceImageObjectKeys }
      : {}),
    faceLibrarySlots,
    backgroundImageUrls:
      smart && backgroundImageUrls.length > 0
        ? backgroundImageUrls
        : undefined,
    ...(smart &&
    backgroundImageUrls.length > 0 &&
    backgroundImageObjectKeys
      ? { backgroundImageObjectKeys }
      : {}),
    videoUrl,
    ...(videoObjectKey ? { videoObjectKey } : {}),
    userPrompt,
    aspect:
      typeof o.aspect === 'string'
        ? o.aspect
        : typeof o.aspectRatio === 'string'
          ? o.aspectRatio
          : undefined,
    resolution: typeof o.resolution === 'string' ? o.resolution : undefined,
    duration,
    referenceDurationMs,
    generateAudio:
      typeof o.generateAudio === 'boolean' ? o.generateAudio : undefined,
    shoeAssetIds: asOptionalIdList(o.shoeAssetIds),
    apparelAssetIds: asOptionalIdList(o.apparelAssetIds),
    faceAssetIds: asOptionalIdList(o.faceAssetIds),
    backgroundAssetIds: asOptionalIdList(o.backgroundAssetIds),
    videoAssetId:
      typeof o.videoAssetId === 'string' && o.videoAssetId.trim()
        ? o.videoAssetId.trim()
        : undefined,
    ...(sourceLabels ? { sourceLabels } : {}),
  }
}
