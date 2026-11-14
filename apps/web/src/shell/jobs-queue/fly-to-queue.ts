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

  const dx = endX - startX
  const dy = endY - startY
  const lift = Math.min(-72, dy * 0.2)

  const flyCls = styles.flySend ?? ''
  const arriveCls = styles.arrive ?? ''

  const el = document.createElement('div')
  el.className = flyCls
  el.setAttribute('aria-hidden', 'true')
  el.style.left = `${startX}px`
  el.style.top = `${startY}px`
  document.body.appendChild(el)

  const anim = el.animate(
    [
      { transform: 'translate(0px, 0px) scale(1)', opacity: 1 },
      {
        transform: `translate(${dx * 0.42}px, ${lift}px) scale(0.72)`,
        opacity: 1,
        offset: 0.42,
      },
      {
        transform: `translate(${dx}px, ${dy}px) scale(0.22)`,
        opacity: 0.15,
      },
    ],
    { duration: 680, easing: 'cubic-bezier(0.2, 0.75, 0.2, 1)', fill: 'forwards' },
  )

  let settled = false
  const done = () => {
    if (settled) return
    settled = true
    el.remove()
    if (arriveCls) {
      to.classList.add(arriveCls)
      window.setTimeout(() => to.classList.remove(arriveCls), 480)
    }
  }
  anim.onfinish = done
  window.setTimeout(done, 900)
}
