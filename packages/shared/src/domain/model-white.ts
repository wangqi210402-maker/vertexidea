import { EFFECT_STILL_MAX_INPUT_IMAGES } from './effectgen.js'
import {
  parseSourceLabels,
  type JobSourceLabel,
} from './job-display-name.js'

/** One run is one standing still plus one seated still. */
export const MODEL_WHITE_IMAGES_PER_ROUND = 2
export const MODEL_WHITE_ROUND_MIN = 1
export const MODEL_WHITE_ROUND_MAX = 4
export const MODEL_WHITE_DEFAULT_ROUNDS = 1

/**
 * Queue slot for one still. The pose text is written later by DeepSeek.
 * Stands for the chosen rounds come first, then the matching sits.
 */
export function modelWhiteSlotId(kind: 'stand' | 'sit', round: number): string {
  return `${kind}-${round}`
}

export function modelWhiteSlotsForRounds(rounds: number): string[] {
  const count = Math.max(
    0,
    Math.min(MODEL_WHITE_ROUND_MAX, Math.floor(rounds)),
  )
  const stands: string[] = []
  const sits: string[] = []
  for (let round = 1; round <= count; round += 1) {
    stands.push(modelWhiteSlotId('stand', round))
    sits.push(modelWhiteSlotId('sit', round))
  }
  return [...stands, ...sits]
}

/** A slot id this job may render. `P1-1` and other fixed pose ids are not slots. */
export function isModelWhiteSlotId(
  value: string,
  rounds: number = MODEL_WHITE_ROUND_MAX,
): boolean {
  const match = /^(stand|sit)-([1-4])$/.exec(value)
  if (!match) return false
  const round = Number(match[2])
  const count = Math.max(
    0,
    Math.min(MODEL_WHITE_ROUND_MAX, Math.floor(rounds)),
  )
  return round >= 1 && round <= count
}

export type ModelWhiteResolution = '1K' | '2K' | '4K'

/**
 * Job progress stays below this while the shared shoe recognition runs.
 * Pose messages never write a lower value.
 */
export const MODEL_WHITE_GENERATE_PROGRESS = 10

export type ModelWhiteThumbView = 'recognize' | 'generate' | 'ready' | 'failed'

export type ModelWhiteThumbOutput = {
  id: string
  url?: string | null
  meta?: Record<string, unknown> | null
}

export function modelWhiteThumbViews(args: {
  status: string
  progress: number
  poses: readonly string[]
  outputs: readonly ModelWhiteThumbOutput[]
}): { pose: string; view: ModelWhiteThumbView; outputId: string | null }[] {
  const abnormal = args.status === 'failed' || args.status === 'cancelled'
  const finished = args.status === 'succeeded' || args.status === 'archived'
  const generating =
    Number.isFinite(args.progress) &&
    args.progress >= MODEL_WHITE_GENERATE_PROGRESS
  return args.poses.map((pose) => {
    const output = args.outputs.find((item) => item.meta?.pose === pose)
    const hasUrl = Boolean(output?.url)
    if (abnormal) return { pose, view: 'failed', outputId: null }
    if (hasUrl && output) return { pose, view: 'ready', outputId: output.id }
    if (finished) return { pose, view: 'failed', outputId: null }
    return {
      pose,
      view: generating ? 'generate' : 'recognize',
      outputId: null,
    }
  })
}

export type ModelWhiteJobInput = {
  feature: 'model-white'
  /** Same-model shoe refs. 图1 of this list is the default color anchor. */
  productImageUrls: string[]
  productImageObjectKeys?: (string | null)[]
  identityImageUrl: string
  identityImageObjectKey?: string
  fullbodyImageUrl: string
  fullbodyImageObjectKey?: string
  garmentImageUrl?: string
  garmentImageObjectKey?: string
  hemNote?: string
  resolution: ModelWhiteResolution
  /** 1–4. Each round is one standing still and one seated still. */
  rounds: number
  /**
   * When set, this job renders and bills only this slot (`stand-1`, `sit-2`).
   * Absent means every slot for `rounds`.
   */
  onlyPose?: string
  userPrompt?: string
  /** Product images that have a SKU. Display only — workers do not read it. */
  sourceLabels?: JobSourceLabel[]
}

/** Missing rounds stay at 1. An explicit value outside 1–4 is rejected. */
export function modelWhiteRounds(raw?: unknown): number {
  const source =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as { rounds?: unknown }).rounds
      : raw
  if (source == null || source === '') return MODEL_WHITE_DEFAULT_ROUNDS
  const value = typeof source === 'number' ? source : Number(String(source).trim())
  if (
    !Number.isInteger(value) ||
    value < MODEL_WHITE_ROUND_MIN ||
    value > MODEL_WHITE_ROUND_MAX
  ) {
    throw new Error('白底模特次数仅支持 1–4')
  }
  return value
}

/**
 * Slots this input will render. `onlyPose` keeps a single clicked still;
 * otherwise every stand and sit for `rounds`.
 */
export function modelWhiteDeliveryPoses(input?: unknown): string[] {
  const rounds = modelWhiteRounds(input)
  const all = modelWhiteSlotsForRounds(rounds)
  if (!input || typeof input !== 'object' || Array.isArray(input)) return all
  const raw = (input as { onlyPose?: unknown }).onlyPose
  if (typeof raw !== 'string') return all
  const pose = raw.trim()
  if (!pose || !all.includes(pose)) return all
  return [pose]
}

/** One still per delivered pose. Invalid rows must not quote zero. */
export function modelWhiteBillablePoseCount(input?: unknown): number {
  return modelWhiteDeliveryPoses(input).length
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

function asUrl(raw: unknown, label: string): string {
  const url = typeof raw === 'string' ? raw.trim() : ''
  if (!url) throw new Error(`请提供${label}`)
  return url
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

function normalizeResolution(raw: unknown): ModelWhiteResolution {
  if (raw == null || raw === '') return '2K'
  const value = String(raw).trim().toUpperCase()
  if (value === '1K' || value === '2K' || value === '4K') return value
  throw new Error('白底模特清晰度仅支持 1K / 2K / 4K')
}

/**
 * Validate model-white job input (create + worker).
 * Does not call recognition or upstream APIs.
 */
export function parseModelWhiteJobInput(raw: unknown): ModelWhiteJobInput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('白底模特参数无效')
  }
  const o = raw as Record<string, unknown>
  if (o.feature != null && o.feature !== 'model-white') {
    throw new Error('白底模特 feature 必须是 model-white')
  }

  const productImageUrls = asUrlList(o.productImageUrls ?? o.imageUrls)
  if (productImageUrls.length < 1) {
    throw new Error('请至少选择一张商品图')
  }
  const identityImageUrl = asUrl(o.identityImageUrl, '模特身份图')
  const fullbodyImageUrl = asUrl(o.fullbodyImageUrl, '模特全身图')
  const garmentRaw =
    typeof o.garmentImageUrl === 'string' ? o.garmentImageUrl.trim() : ''
  const garmentImageUrl = garmentRaw || undefined
  const refCount =
    2 + productImageUrls.length + (garmentImageUrl ? 1 : 0)
  if (refCount > EFFECT_STILL_MAX_INPUT_IMAGES) {
    throw new Error(
      `参考图合计 ${refCount} 张，超过当前生图模型上限 ${EFFECT_STILL_MAX_INPUT_IMAGES} 张，请减少商品图后再试`,
    )
  }

  const hemNoteRaw = typeof o.hemNote === 'string' ? o.hemNote.trim() : ''
  const userPromptRaw =
    typeof o.userPrompt === 'string'
      ? o.userPrompt
      : typeof o.prompt === 'string'
        ? o.prompt
        : ''

  const sourceLabels = parseSourceLabels(o.sourceLabels)
  const productImageObjectKeys = optionalObjectKeyList(o.productImageObjectKeys)
  const identityImageObjectKey = optionalObjectKey(o.identityImageObjectKey)
  const fullbodyImageObjectKey = optionalObjectKey(o.fullbodyImageObjectKey)
  const garmentImageObjectKey = optionalObjectKey(o.garmentImageObjectKey)
  const rounds = modelWhiteRounds(o)
  const onlyPose = parseOnlyPose(o.onlyPose, rounds)

  return {
    feature: 'model-white',
    productImageUrls,
    ...(productImageObjectKeys ? { productImageObjectKeys } : {}),
    identityImageUrl,
    ...(identityImageObjectKey ? { identityImageObjectKey } : {}),
    fullbodyImageUrl,
    ...(fullbodyImageObjectKey ? { fullbodyImageObjectKey } : {}),
    garmentImageUrl,
    ...(garmentImageObjectKey ? { garmentImageObjectKey } : {}),
    hemNote: hemNoteRaw || undefined,
    resolution: normalizeResolution(o.resolution),
    rounds,
    ...(onlyPose ? { onlyPose } : {}),
    userPrompt: userPromptRaw.trim() || undefined,
    ...(sourceLabels ? { sourceLabels } : {}),
  }
}

function parseOnlyPose(raw: unknown, rounds: number): string | undefined {
  if (raw == null || raw === '') return undefined
  if (typeof raw !== 'string' || !isModelWhiteSlotId(raw.trim(), rounds)) {
    throw new Error('姿势无效')
  }
  return raw.trim()
}
