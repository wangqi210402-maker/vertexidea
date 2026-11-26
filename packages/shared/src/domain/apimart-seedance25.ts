/**
 * APIMart Seedance 2.5 video helpers.
 * Docs: https://docs.apimart.ai/cn/api-reference/videos/seedance-2-5/generation
 */

export function isApimartSeedance25ModelKey(modelKey: string): boolean {
  const k = modelKey.trim().toLowerCase()
  return k === 'seedance-2.5' || k.startsWith('seedance-2.5')
}

/** Official: each ref video 2–30s; total ≤30s. */
export const SEEDANCE25_MAX_REFERENCE_VIDEO_DURATION_SEC = 30
export const SEEDANCE25_MIN_REFERENCE_VIDEO_DURATION_SEC = 2

/**
 * Official Seedance 2.5 reference still bounds (docs.apimart.ai).
 * Each edge must be in [min, max]; workers proportionally downscale oversize
 * (aspect ratio kept) before submit — never stretch or crop.
 */
export const SEEDANCE25_REF_IMAGE_MIN_EDGE = 300
export const SEEDANCE25_REF_IMAGE_MAX_EDGE = 6000

/**
 * Assert reference video length for Seedance 2.5 multimodal reference.
 */
export function assertSeedance25ReferenceVideoDuration(input: {
  referenceVideoSec: number
  maxReferenceVideoSec?: number
  minReferenceVideoSec?: number
}): void {
  const ref = Math.max(0, Math.round(input.referenceVideoSec))
  const maxRef =
    input.maxReferenceVideoSec ?? SEEDANCE25_MAX_REFERENCE_VIDEO_DURATION_SEC
  const minRef =
    input.minReferenceVideoSec ?? SEEDANCE25_MIN_REFERENCE_VIDEO_DURATION_SEC
  if (ref < minRef) {
    throw new Error(
      `参考视频时长不能短于 ${minRef} 秒（当前约 ${ref} 秒）`,
    )
  }
  if (ref > maxRef) {
    throw new Error(
      `参考视频总时长不能超过 ${maxRef} 秒（当前约 ${ref} 秒）`,
    )
  }
}

/** True when either edge is below the Seedance still minimum. */
export function seedance25ReferenceImageTooSmall(
  width: number,
  height: number,
  minEdge = SEEDANCE25_REF_IMAGE_MIN_EDGE,
): boolean {
  const w = Math.round(width)
  const h = Math.round(height)
  return w < minEdge || h < minEdge
}

/** True when either edge exceeds the Seedance still maximum. */
export function seedance25ReferenceImageNeedsDownscale(
  width: number,
  height: number,
  maxEdge = SEEDANCE25_REF_IMAGE_MAX_EDGE,
): boolean {
  const w = Math.round(width)
  const h = Math.round(height)
  return w > maxEdge || h > maxEdge
}

/**
 * Reject undersized stills with a clear slot label (e.g. `@图片2`).
 * Oversized stills are downscaled by the worker — do not throw here.
 */
export function assertSeedance25ReferenceImageSize(input: {
  width: number
  height: number
  label?: string
  minEdge?: number
  maxEdge?: number
}): void {
  const minEdge = input.minEdge ?? SEEDANCE25_REF_IMAGE_MIN_EDGE
  const maxEdge = input.maxEdge ?? SEEDANCE25_REF_IMAGE_MAX_EDGE
  const w = Math.round(input.width)
  const h = Math.round(input.height)
  const who = input.label?.trim() ? `${input.label.trim()} ` : ''
  if (seedance25ReferenceImageTooSmall(w, h, minEdge)) {
    throw new Error(
      `参考图 ${who}过小（当前 ${w}×${h}），宽高均需在 ${minEdge}–${maxEdge} 像素之间`,
    )
  }
}

/**
 * Reference-to-video prompts must not carry edit/extend wording.
 * Upstream re-reads the prompt and rejects a `reference` task that still
 * looks like video edit (`TaskTypeMismatch`).
 */
export function scrubSeedanceReferencePrompt(prompt: string): string {
  return prompt
    .replace(/编辑视频[：:]/gu, '')
    .replace(/待编辑/gu, '作为参考')
    .replace(/替换为/gu, '呈现为')
    .replace(/换成/gu, '呈现为')
    .replace(/替换/gu, '呈现')
    .replace(/删除/gu, '不保留')
    .replace(/修改/gu, '调整')
    .replace(/增加/gu, '带上')
    .replace(/去掉/gu, '不保留')
    .replace(/延长/gu, '接上')
    .replace(/续写/gu, '接着')
    .replace(/延续/gu, '接着')
    .replace(/编辑/gu, '')
    .replace(/[ \t]{2,}/gu, ' ')
    .replace(/\n{3,}/gu, '\n\n')
    .trim()
}

/**
 * Shoe-swap lead for Seedance 2.5 多参（参考生视频）.
 * Keeps `@图片N` / `@视频N` tokens and drops edit-intent wording.
 */
export function toApimartSeedanceReferencePrompt(input: {
  prompt: string
  mode: 'shoe' | 'shoe_face' | 'shoe_apparel' | 'shoe_apparel_face' | 'smart'
}): string {
  const body = scrubSeedanceReferencePrompt(input.prompt)
  let appearance: string
  if (input.mode === 'smart') {
    appearance =
      '外观按同一次调用里已经给出的参考图对应槽位呈现，其余跟随@视频1。'
  } else {
    const parts = ['鞋款外观以鞋类参考图（@图片）为准']
    if (input.mode === 'shoe_apparel' || input.mode === 'shoe_apparel_face') {
      parts.push('服装以对应衣服参考图为准')
    }
    if (input.mode === 'shoe_face' || input.mode === 'shoe_apparel_face') {
      parts.push('人物外貌以对应人脸参考图为准')
    }
    appearance = `${parts.join('，')}。`
  }
  const lead = `参考@视频1的运镜、节奏与场景空间生成成片。${appearance}`
  return body ? `${lead}\n\n${body}` : lead
}
