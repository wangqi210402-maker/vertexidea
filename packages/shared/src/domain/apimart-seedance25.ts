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
 * Assert reference video length for Seedance 2.5 multimodal / edit.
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

/**
 * Ensure edit-intent wording for Seedance video-edit shoe-swap.
 * Keeps `@图片N` / `@视频N` tokens (Seedance labels).
 */
export function toApimartSeedanceEditPrompt(input: {
  prompt: string
  mode: 'shoe' | 'shoe_face' | 'shoe_apparel' | 'shoe_apparel_face' | 'smart'
}): string {
  const body = input.prompt.trim()
  const hasEditIntent =
    /编辑|替换|删除|修改|增加|去掉|换成/u.test(body) &&
    /@视频\d+/u.test(body)

  const shoeClause = '将@视频1中的鞋子替换为鞋类参考图（@图片）的鞋款外观'
  let faceClause = ''
  let apparelClause = ''
  if (input.mode === 'smart') {
    const lead =
      '编辑视频：按同一次调用里已经给出的参考图，只替换对应槽位，其余跟随@视频1。'
    if (!hasEditIntent) {
      return body ? `${lead}\n\n${body}` : lead
    }
    const stripped = body.replace(
      /^生成一条\s*\d+(?:\.\d+)?\s*秒[、，,\s]*/u,
      '',
    )
    if (!/编辑视频/u.test(stripped)) {
      return `${lead}\n\n${stripped}`
    }
    return stripped
  }
  if (input.mode === 'shoe_face' || input.mode === 'shoe_apparel_face') {
    faceClause = '；人物外貌替换为对应人脸参考图'
  }
  if (input.mode === 'shoe_apparel' || input.mode === 'shoe_apparel_face') {
    apparelClause = '；服装替换为对应衣服参考图'
  }

  const lead = `编辑视频：${shoeClause}${apparelClause}${faceClause}。运镜、节奏与场景空间以@视频1为准。`

  if (!hasEditIntent) {
    return body ? `${lead}\n\n${body}` : lead
  }
  // Still strip pure T2V opening that fights edit classification.
  const stripped = body.replace(
    /^生成一条\s*\d+(?:\.\d+)?\s*秒[、，,\s]*/u,
    '',
  )
  if (!/编辑视频/u.test(stripped)) {
    return `${lead}\n\n${stripped}`
  }
  return stripped
}
