import { EFFECT_STILL_MAX_INPUT_IMAGES } from './effectgen.js'
import {
  parseSourceLabels,
  type JobSourceLabel,
} from './job-display-name.js'

/** Fixed e-commerce white-background angles. Order is the delivery order. */
export const WHITE_BG_ANGLE_IDS = [
  'side45',
  'front',
  'inner',
  'heel',
  'sole',
  'top',
] as const

export type WhiteBgAngleId = (typeof WHITE_BG_ANGLE_IDS)[number]

export const WHITE_BG_ANGLE_LABEL: Record<WhiteBgAngleId, string> = {
  side45: '45°侧面',
  front: '正面',
  inner: '内侧',
  heel: '后跟正面',
  sole: '鞋底',
  top: '俯视',
}

export type WhiteBgResolution = '2K' | '4K'

/** One round regenerates the full selected angle set (variants). */
export const WHITE_BG_ROUND_MIN = 1
export const WHITE_BG_ROUND_MAX = 1
export const WHITE_BG_DEFAULT_ROUNDS = 1

/**
 * Job progress stays below this while the shared recognition message runs.
 * Angle messages never write a lower value, so the task card can tell
 * 识图 from 生成 without reading the dossier.
 */
export const WHITE_BG_GENERATE_PROGRESS = 10

export type WhiteBgThumbView = 'recognize' | 'generate' | 'ready' | 'failed'

export type WhiteBgThumbOutput = {
  id: string
  url?: string | null
  meta?: Record<string, unknown> | null
}

/** One still in delivery order: round-major, then canonical angles. */
export type WhiteBgDeliverySlot = {
  angle: WhiteBgAngleId
  /** 1-based round index. */
  round: number
}

/**
 * Expand selected angles × rounds into delivery slots.
 * Round 1 = first full set; round 2+ = additional variants of the same angles.
 */
export function whiteBgDeliverySlots(
  angles: readonly WhiteBgAngleId[],
  rounds: number,
): WhiteBgDeliverySlot[] {
  const r = Math.min(
    WHITE_BG_ROUND_MAX,
    Math.max(WHITE_BG_ROUND_MIN, Math.trunc(rounds) || WHITE_BG_DEFAULT_ROUNDS),
  )
  const out: WhiteBgDeliverySlot[] = []
  for (let round = 1; round <= r; round++) {
    for (const angle of angles) {
      out.push({ angle, round })
    }
  }
  return out
}

/**
 * One view per delivery slot (angle × round), in the given order.
 * A failed job does not treat already-written images as success.
 * Legacy outputs without `meta.round` match round 1.
 */
export function whiteBgThumbViews(args: {
  status: string
  progress: number
  slots: readonly WhiteBgDeliverySlot[]
  outputs: readonly WhiteBgThumbOutput[]
}): {
  angle: string
  round: number
  view: WhiteBgThumbView
  outputId: string | null
}[] {
  const abnormal = args.status === 'failed' || args.status === 'cancelled'
  const finished = args.status === 'succeeded' || args.status === 'archived'
  const generating =
    Number.isFinite(args.progress) && args.progress >= WHITE_BG_GENERATE_PROGRESS
  return args.slots.map((slot) => {
    const output = args.outputs.find((item) => {
      const meta = item.meta
      if (!meta || typeof meta !== 'object') return false
      if (meta.angle !== slot.angle) return false
      const round =
        typeof meta.round === 'number' && Number.isFinite(meta.round)
          ? Math.trunc(meta.round)
          : 1
      return round === slot.round
    })
    const hasUrl = Boolean(output?.url)
    if (abnormal) {
      return {
        angle: slot.angle,
        round: slot.round,
        view: 'failed' as const,
        outputId: null,
      }
    }
    if (hasUrl && output) {
      return {
        angle: slot.angle,
        round: slot.round,
        view: 'ready' as const,
        outputId: output.id,
      }
    }
    if (finished) {
      return {
        angle: slot.angle,
        round: slot.round,
        view: 'failed' as const,
        outputId: null,
      }
    }
    return {
      angle: slot.angle,
      round: slot.round,
      view: generating ? ('generate' as const) : ('recognize' as const),
      outputId: null,
    }
  })
}

export type WhiteBgJobInput = {
  feature: 'white-bg'
  /** Same-model product refs. 图1 is the default color / texture anchor. */
  imageUrls: string[]
  /** Aligned with `imageUrls`. The worker signs from these keys. */
  imageObjectKeys?: (string | null)[]
  /** Selected angles in canonical order. */
  angles: WhiteBgAngleId[]
  resolution: WhiteBgResolution
  /** Fixed at 1. Each round regenerates the full selected angle set. */
  rounds: number
  /** Optional note: which color, or which image is the texture anchor. */
  userPrompt?: string
  /** Product images that have a SKU. Display only — workers do not read it. */
  sourceLabels?: JobSourceLabel[]
}

const ANGLE_SET = new Set<string>(WHITE_BG_ANGLE_IDS)

export function isWhiteBgAngleId(value: string): value is WhiteBgAngleId {
  return ANGLE_SET.has(value)
}

export function whiteBgAngleLabel(id: WhiteBgAngleId): string {
  return WHITE_BG_ANGLE_LABEL[id]
}

/** Missing rounds stay at 1. An explicit value outside 1 is rejected. */
export function whiteBgRounds(raw?: unknown): number {
  const source =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as { rounds?: unknown }).rounds
      : raw
  if (source == null || source === '') return WHITE_BG_DEFAULT_ROUNDS
  const value =
    typeof source === 'number' ? source : Number(String(source).trim())
  if (
    !Number.isInteger(value) ||
    value < WHITE_BG_ROUND_MIN ||
    value > WHITE_BG_ROUND_MAX
  ) {
    throw new Error('白底图次数仅支持 1')
  }
  return value
}

function uniqueSelectedAngles(input: unknown): WhiteBgAngleId[] {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return []
  const angles = (input as { angles?: unknown }).angles
  if (!Array.isArray(angles)) return []
  const seen = new Set<WhiteBgAngleId>()
  for (const id of angles) {
    if (typeof id === 'string' && isWhiteBgAngleId(id)) seen.add(id)
  }
  return WHITE_BG_ANGLE_IDS.filter((id) => seen.has(id))
}

/**
 * How many stills this input will generate and bill = angles × rounds.
 * Invalid or empty input bills as one so a bad row cannot quote zero.
 */
export function whiteBgBillableAngleCount(input: unknown): number {
  const angles = uniqueSelectedAngles(input)
  if (angles.length < 1) return 1
  let rounds = WHITE_BG_DEFAULT_ROUNDS
  try {
    rounds = whiteBgRounds(input)
  } catch {
    rounds = WHITE_BG_DEFAULT_ROUNDS
  }
  return angles.length * rounds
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

function asUrlList(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    throw new Error('商品图必须是图片地址列表')
  }
  return raw
    .filter((u): u is string => typeof u === 'string')
    .map((u) => u.trim())
    .filter(Boolean)
}

function normalizeResolution(raw: unknown): WhiteBgResolution {
  if (raw == null || raw === '') return '2K'
  const value = String(raw).trim().toUpperCase()
  if (value === '2K' || value === '4K') return value
  throw new Error('白底图清晰度仅支持 2K / 4K')
}

/**
 * Validate white-bg job input (create + worker).
 * Does not call recognition or upstream APIs.
 * Selected angles are rewritten into canonical order.
 */
export function parseWhiteBgJobInput(raw: unknown): WhiteBgJobInput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('白底图参数无效')
  }
  const o = raw as Record<string, unknown>
  if (o.feature != null && o.feature !== 'white-bg') {
    throw new Error('白底图 feature 必须是 white-bg')
  }

  const imageUrls = asUrlList(o.imageUrls)
  if (imageUrls.length < 1) {
    throw new Error('请至少上传一张同一型号的商品图')
  }
  if (imageUrls.length > EFFECT_STILL_MAX_INPUT_IMAGES) {
    throw new Error(
      `商品图 ${imageUrls.length} 张，超过当前生图模型上限 ${EFFECT_STILL_MAX_INPUT_IMAGES} 张，请减少后再试`,
    )
  }

  if (!Array.isArray(o.angles) || o.angles.length < 1) {
    throw new Error('请至少选择一个角度')
  }
  const picked = new Set<WhiteBgAngleId>()
  for (const item of o.angles) {
    if (typeof item !== 'string' || !isWhiteBgAngleId(item)) {
      throw new Error('角度无效')
    }
    picked.add(item)
  }
  const angles = WHITE_BG_ANGLE_IDS.filter((id) => picked.has(id))
  if (angles.length < 1) {
    throw new Error('请至少选择一个角度')
  }

  const userPromptRaw =
    typeof o.userPrompt === 'string'
      ? o.userPrompt
      : typeof o.prompt === 'string'
        ? o.prompt
        : ''
  const userPrompt = userPromptRaw.trim() || undefined
  const sourceLabels = parseSourceLabels(o.sourceLabels)
  const imageObjectKeys = optionalObjectKeyList(o.imageObjectKeys)

  return {
    feature: 'white-bg',
    imageUrls,
    ...(imageObjectKeys ? { imageObjectKeys } : {}),
    angles,
    resolution: normalizeResolution(o.resolution),
    rounds: whiteBgRounds(o),
    userPrompt,
    ...(sourceLabels ? { sourceLabels } : {}),
  }
}
