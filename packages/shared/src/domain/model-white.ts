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

/** Standing variants, in round order. */
export const MODEL_WHITE_STAND_IDS = ['P1-1', 'P1-2', 'P1-3', 'P1-4'] as const

/** Seated variants, in round order. */
export const MODEL_WHITE_SIT_IDS = ['P2-1', 'P2-2', 'P2-3', 'P2-4'] as const

/** motoutu pose library. Delivery is the selected rounds: stands, then sits. */
export const MODEL_WHITE_POSE_IDS = [
  ...MODEL_WHITE_STAND_IDS,
  ...MODEL_WHITE_SIT_IDS,
] as const

export type ModelWhitePoseId = (typeof MODEL_WHITE_POSE_IDS)[number]

export const MODEL_WHITE_POSE_LABEL: Record<ModelWhitePoseId, string> = {
  'P1-1': '正面走姿',
  'P1-2': '侧身交叉',
  'P1-3': '正面站定',
  'P1-4': '前后错步',
  'P2-1': '坐姿交叠',
  'P2-2': '坐姿并腿',
  'P2-3': '坐姿伸腿',
  'P2-4': '坐姿平放',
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
  userPrompt?: string
  /** Product images that have a SKU. Display only — workers do not read it. */
  sourceLabels?: JobSourceLabel[]
}

const POSE_SET = new Set<string>(MODEL_WHITE_POSE_IDS)

export function isModelWhitePoseId(value: string): value is ModelWhitePoseId {
  return POSE_SET.has(value)
}

export function modelWhitePoseLabel(id: ModelWhitePoseId): string {
  return MODEL_WHITE_POSE_LABEL[id]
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

/** Stands for the chosen rounds, then the matching seated stills. */
export function modelWhitePosesForRounds(rounds: number): ModelWhitePoseId[] {
  return [
    ...MODEL_WHITE_STAND_IDS.slice(0, rounds),
    ...MODEL_WHITE_SIT_IDS.slice(0, rounds),
  ]
}

/** Two stills per round. Invalid rows must not quote zero. */
export function modelWhiteBillablePoseCount(input?: unknown): number {
  return modelWhitePosesForRounds(modelWhiteRounds(input)).length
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
    rounds: modelWhiteRounds(o),
    userPrompt: userPromptRaw.trim() || undefined,
    ...(sourceLabels ? { sourceLabels } : {}),
  }
}
