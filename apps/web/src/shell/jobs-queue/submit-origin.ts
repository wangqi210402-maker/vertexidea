import type { FormEvent } from 'react'

/** Resolve the submit control that originated a job create (for fly-to animation). */
export function submitOriginFromEvent(
  e?: FormEvent | null,
): HTMLElement | null {
  const target = e?.currentTarget
  if (target instanceof HTMLFormElement) {
    return target.querySelector('button[type="submit"]')
  }
  if (target instanceof HTMLElement) return target
  return null
}
