import type { Template } from '@vertexidea/shared'

/** Format whole seconds as m:ss for wall badges. */
export function formatTemplateDuration(sec: number): string {
  const whole = Math.max(0, Math.floor(sec))
  const m = Math.floor(whole / 60)
  const s = whole % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

/**
 * Real preview length from `dur:N` tag (seconds). Null when unknown —
 * never invent a hash-based placeholder.
 */
export function templateDurationSec(t: Pick<Template, 'tags'>): number | null {
  const tag = t.tags.find((x) => x.startsWith('dur:'))
  if (!tag) return null
  const n = Number(tag.slice(4))
  if (!Number.isFinite(n) || n < 1) return null
  return Math.round(n)
}
