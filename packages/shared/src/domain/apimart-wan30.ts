/**
 * APIMart Wan 3.0「参考生视频」wire helpers.
 * Docs: https://docs.apimart.ai/cn/api-reference/videos/wan3.0-video/generation
 */

/** Catalog / upstream model keys for wan3.0 (+ prime). */
export function isApimartWan30ModelKey(modelKey: string): boolean {
  const k = modelKey.trim().toLowerCase()
  return (
    k === 'wan3.0-video' ||
    k === 'wan3.0-video-prime' ||
    k.startsWith('wan3.0-video')
  )
}

/**
 * Map internal `@图片N` / `@视频N` tokens to APIMart Wan prompt labels
 * `图N` / `视频N` (per-modality 1-based indices).
 */
export function toApimartWanReferencePrompt(prompt: string): string {
  return prompt
    .replace(/@图片(\d+)/gu, '图$1')
    .replace(/@视频(\d+)/gu, '视频$1')
}

/** Official: each clip 1–15s, total reference video duration ≤15s. */
export const WAN30_MAX_REFERENCE_VIDEO_DURATION_SEC = 15

/**
 * With reference video: input video total + output duration ≤ 30s.
 * Throws a Chinese Error when the pair is illegal.
 */
export function assertWan30ReferenceDurationBudget(input: {
  referenceVideoSec: number
  outputDurationSec: number
  maxReferenceVideoSec?: number
}): void {
  const ref = Math.max(0, Math.round(input.referenceVideoSec))
  const out = Math.max(0, Math.round(input.outputDurationSec))
  const maxRef =
    input.maxReferenceVideoSec ?? WAN30_MAX_REFERENCE_VIDEO_DURATION_SEC
  if (ref < 1) {
    throw new Error('参考视频时长无效')
  }
  if (ref > maxRef) {
    throw new Error(
      `参考视频总时长不能超过 ${maxRef} 秒（当前约 ${ref} 秒）`,
    )
  }
  if (ref + out > 30) {
    throw new Error(
      `参考视频 ${ref} 秒 + 成片 ${out} 秒超过 Wan3.0 上限 30 秒，请缩短参考片或成片时长`,
    )
  }
}
