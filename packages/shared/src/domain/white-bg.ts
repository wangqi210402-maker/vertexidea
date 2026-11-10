import { EFFECT_STILL_MAX_INPUT_IMAGES } from './effectgen.js'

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

/**
 * One view per selected angle, in the given order.
 * A failed job does not treat already-written images as success.
 */
export function whiteBgThumbViews(args: {
  status: string
  progress: number
  angles: readonly string[]
  outputs: readonly WhiteBgThumbOutput[]
}): { angle: string; view: WhiteBgThumbView; outputId: string | null }[] {
  const abnormal = args.status === 'failed' || args.status === 'cancelled'
  const finished = args.status === 'succeeded' || args.status === 'archived'
  const generating =
    Number.isFinite(args.progress) && args.progress >= WHITE_BG_GENERATE_PROGRESS
  return args.angles.map((angle) => {
    const output = args.outputs.find((item) => item.meta?.angle === angle)
    const hasUrl = Boolean(output?.url)
    if (abnormal) {
      return { angle, view: 'failed', outputId: null }
    }
    if (hasUrl && output) {
      return { angle, view: 'ready', outputId: output.id }
    }
    if (finished) {
      return { angle, view: 'failed', outputId: null }
    }
    return {
      angle,
      view: generating ? 'generate' : 'recognize',
      outputId: null,
    }
  })
}

export type WhiteBgJobInput = {
  feature: 'white-bg'
  /** Same-model product refs. 图1 is the default color / texture anchor. */
  imageUrls: string[]
  /** Selected angles in canonical order. */
  angles: WhiteBgAngleId[]
  resolution: WhiteBgResolution
  /** Optional note: which color, or which image is the texture anchor. */
  userPrompt?: string
}

const ANGLE_SET = new Set<string>(WHITE_BG_ANGLE_IDS)

export function isWhiteBgAngleId(value: string): value is WhiteBgAngleId {
  return ANGLE_SET.has(value)
}

export function whiteBgAngleLabel(id: WhiteBgAngleId): string {
  return WHITE_BG_ANGLE_LABEL[id]
}

/**
 * How many angles this input will generate and bill.
 * Invalid or empty input bills as one so a bad row cannot quote zero.
 */
export function whiteBgBillableAngleCount(input: unknown): number {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return 1
  const angles = (input as { angles?: unknown }).angles
  if (!Array.isArray(angles)) return 1
  const seen = new Set<string>()
  for (const id of angles) {
    if (typeof id === 'string' && ANGLE_SET.has(id)) seen.add(id)
  }
  if (seen.size < 1) return 1
  return Math.min(WHITE_BG_ANGLE_IDS.length, seen.size)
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

  return {
    feature: 'white-bg',
    imageUrls,
    angles,
    resolution: normalizeResolution(o.resolution),
    userPrompt,
  }
}
