import { useEffect, useState } from 'react'
import { useLocation, useOutlet } from 'react-router-dom'
import styles from './page-transition.module.css'

function moduleIdFromPath(pathname: string): string {
  return pathname.split('/').filter(Boolean)[0] ?? ''
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined') return false
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  })

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduced(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  return reduced
}

/**
 * Single-slot enter-only fade on moduleId (first path segment) change.
 * Previous module unmounts immediately; incoming page fades in.
 * Feature segments within a module do not trigger shell transition.
 */
export function PageTransitionOutlet() {
  const outlet = useOutlet()
  const { pathname } = useLocation()
  const moduleId = moduleIdFromPath(pathname)
  const reducedMotion = usePrefersReducedMotion()

  if (reducedMotion) {
    return <div className={styles.host}>{outlet}</div>
  }

  return (
    <div className={styles.host}>
      <div className={styles.slotEnter} data-nav-slot="enter" key={moduleId}>
        {outlet}
      </div>
    </div>
  )
}
