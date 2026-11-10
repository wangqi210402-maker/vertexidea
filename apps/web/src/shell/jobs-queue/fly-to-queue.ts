import styles from './jobs-queue.module.css'

/**
 * Animate a small chip from `from` toward the jobs-queue icon.
 * No-op when reduced motion or either element is missing.
 */
export function flyToJobsQueue(
  from: HTMLElement | null | undefined,
  to: HTMLElement | null | undefined,
): void {
  if (!from || !to) return
  if (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  ) {
    return
  }

  const a = from.getBoundingClientRect()
  const b = to.getBoundingClientRect()
  const startX = a.left + a.width / 2
  const startY = a.top + a.height / 2
  const endX = b.left + b.width / 2
  const endY = b.top + b.height / 2

  const el = document.createElement('div')
  el.className = styles.flyDot
  el.setAttribute('aria-hidden', 'true')
  el.style.left = `${startX}px`
  el.style.top = `${startY}px`
  document.body.appendChild(el)

  // Force layout so the transition starts from the origin.
  void el.getBoundingClientRect()
  el.style.transform = `translate(${endX - startX}px, ${endY - startY}px) scale(0.35)`
  el.style.opacity = '0'

  const cleanup = () => {
    el.removeEventListener('transitionend', cleanup)
    el.remove()
  }
  el.addEventListener('transitionend', cleanup)
  window.setTimeout(cleanup, 900)
}
