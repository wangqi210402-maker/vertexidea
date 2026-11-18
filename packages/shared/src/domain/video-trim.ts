import type { Asset } from './assets.js'
import {
  isApimartSeedance25ModelKey,
  SEEDANCE25_MAX_REFERENCE_VIDEO_DURATION_SEC,
  SEEDANCE25_MIN_REFERENCE_VIDEO_DURATION_SEC,
} from './apimart-seedance25.js'
import {
  isApimartWan30ModelKey,
  WAN30_MAX_REFERENCE_VIDEO_DURATION_SEC,
} from './apimart-wan30.js'

/** Same rounding the workbench uses before comparing a clip to a model cap. */
export function roundedMediaSeconds(sec: number): number {
  if (!Number.isFinite(sec) || sec <= 0) return 0
  return Math.round(sec)
}

export type TrimRange = {
  startSec: number
  endSec: number
}

/**
 * Reference-video window for the selected model.
 * Catalog `maxReferenceVideoDurationSec` wins. Wan 3.0 and Seedance 2.5
 * still get their official caps when an older catalog row omitted the field.
 * Null when this model has no reference-video cap.
 * Seedance 2.5 (`seedance-2.5*`) is 2s–cap; every other capped model is 1s–cap.
 */
export function referenceVideoTrimBounds(input: {
  modelKey: string
  maxReferenceVideoDurationSec?: number | null
}): { minSec: number; maxSec: number } | null {
  const max = referenceVideoCapSec(input)
  if (max == null) return null
  const min = isApimartSeedance25ModelKey(input.modelKey)
    ? SEEDANCE25_MIN_REFERENCE_VIDEO_DURATION_SEC
    : 1
  if (min > max) return null
  return { minSec: min, maxSec: max }
}

function referenceVideoCapSec(input: {
  modelKey: string
  maxReferenceVideoDurationSec?: number | null
}): number | null {
  const fromCaps = input.maxReferenceVideoDurationSec
  if (fromCaps != null && Number.isFinite(fromCaps) && fromCaps >= 1) {
    return fromCaps
  }
  if (isApimartWan30ModelKey(input.modelKey)) {
    return WAN30_MAX_REFERENCE_VIDEO_DURATION_SEC
  }
  if (isApimartSeedance25ModelKey(input.modelKey)) {
    return SEEDANCE25_MAX_REFERENCE_VIDEO_DURATION_SEC
  }
  return null
}

export function defaultTrimRange(input: {
  durationSec: number
  minSec: number
  maxSec: number
}): TrimRange {
  const duration = finiteDuration(input.durationSec)
  const end = Math.min(duration, Math.max(0, input.maxSec))
  return { startSec: 0, endSec: Math.max(0, end) }
}

/**
 * Move one edge. The other edge stays. The dragged edge stops at the
 * min/max length instead of pushing its partner.
 */
export function dragTrimEdge(input: {
  durationSec: number
  startSec: number
  endSec: number
  edge: 'start' | 'end'
  nextSec: number
  minSec: number
  maxSec: number
}): TrimRange {
  const duration = finiteDuration(input.durationSec)
  const placed = placeRange(input.startSec, input.endSec, duration)
  const minLen = Math.max(0, input.minSec)
  const maxLen = Math.max(minLen, input.maxSec)
  if (input.edge === 'start') {
    const lo = Math.max(0, placed.endSec - maxLen)
    const hi = Math.max(lo, placed.endSec - minLen)
    return {
      startSec: clamp(input.nextSec, lo, Math.min(hi, duration)),
      endSec: placed.endSec,
    }
  }
  const lo = Math.min(duration, placed.startSec + minLen)
  const hi = Math.min(duration, placed.startSec + maxLen)
  if (lo > hi) {
    return { startSec: placed.startSec, endSec: hi }
  }
  return {
    startSec: placed.startSec,
    endSec: clamp(input.nextSec, lo, hi),
  }
}

/** Slide the whole window. Length stays inside min/max and inside the clip. */
export function slideTrimWindow(input: {
  durationSec: number
  startSec: number
  endSec: number
  deltaSec: number
  minSec: number
  maxSec: number
}): TrimRange {
  const duration = finiteDuration(input.durationSec)
  const placed = placeRange(input.startSec, input.endSec, duration)
  const minLen = Math.max(0, input.minSec)
  const maxLen = Math.max(minLen, input.maxSec)
  let len = placed.endSec - placed.startSec
  len = clamp(len, Math.min(minLen, duration), Math.min(maxLen, duration))
  const maxStart = Math.max(0, duration - len)
  const start = clamp(placed.startSec + input.deltaSec, 0, maxStart)
  return { startSec: start, endSec: start + len }
}

/**
 * Server-side clamp. Pulls a too-long selection back to the cap.
 * A selection shorter than the model minimum is rejected.
 */
export function resolveTrimRange(input: {
  durationSec: number
  startSec: number
  endSec: number
  minSec: number
  maxSec: number
}): { ok: true; startSec: number; endSec: number } | { ok: false; message: string } {
  const duration = input.durationSec
  if (!Number.isFinite(duration) || duration <= 0) {
    return { ok: false, message: '参考视频时长无效' }
  }
  if (!Number.isFinite(input.startSec) || !Number.isFinite(input.endSec)) {
    return { ok: false, message: '裁剪区间无效' }
  }
  let start = Math.max(0, input.startSec)
  let end = Math.min(duration, input.endSec)
  if (end < start) return { ok: false, message: '裁剪区间无效' }
  const maxLen = input.maxSec
  if (end - start > maxLen + 0.001) {
    end = start + maxLen
    if (end > duration) {
      end = duration
      start = Math.max(0, end - maxLen)
    }
  }
  if (end - start + 0.001 < input.minSec) {
    return { ok: false, message: `选区短于最短 ${input.minSec} 秒` }
  }
  return { ok: true, startSec: start, endSec: end }
}

/** Null when the probed file can be submitted to this model. */
export function trimmedDurationIssue(
  probedSec: number,
  minSec: number,
  maxSec: number,
): string | null {
  const rounded = roundedMediaSeconds(probedSec)
  if (rounded < minSec) {
    return `裁剪结果约 ${rounded} 秒，短于最短 ${minSec} 秒`
  }
  if (rounded > maxSec) {
    return `裁剪结果约 ${rounded} 秒，超过上限 ${maxSec} 秒`
  }
  return null
}

export type TrimMediaRequest = {
  modelId: string
  startSec: number
  endSec: number
  assetId?: string
  templateId?: string
}

export type TrimMediaResult = {
  asset: Asset
}

function finiteDuration(sec: number): number {
  if (!Number.isFinite(sec) || sec <= 0) return 0
  return sec
}

function placeRange(startSec: number, endSec: number, duration: number): TrimRange {
  const start = clamp(startSec, 0, duration)
  const end = clamp(endSec, 0, duration)
  if (end < start) return { startSec: start, endSec: start }
  return { startSec: start, endSec: end }
}

function clamp(n: number, lo: number, hi: number): number {
  if (!Number.isFinite(n)) return lo
  if (hi < lo) return lo
  return Math.min(hi, Math.max(lo, n))
}
