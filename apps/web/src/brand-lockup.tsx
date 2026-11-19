import { SITE_NAME } from './brand'
import styles from './brand-lockup.module.css'

type BrandLockupProps = {
  tag?: string
  size?: 'bar' | 'display'
  /** Mark only. Used when the sidebar is an icon rail. */
  compact?: boolean
}

/** Snowman mark plus the site name. The mark is also the browser icon. */
export function BrandLockup({ tag, size = 'bar', compact = false }: BrandLockupProps) {
  if (compact) {
    return (
      <span className={styles.compact}>
        <img className={styles.mark} src="/favicon.svg" alt={SITE_NAME} />
      </span>
    )
  }
  return (
    <span className={size === 'display' ? styles.display : styles.bar}>
      <img className={styles.mark} src="/favicon.svg" alt="" />
      <span className={styles.name}>{SITE_NAME}</span>
      {tag ? <span className={styles.tag}>{tag}</span> : null}
    </span>
  )
}
