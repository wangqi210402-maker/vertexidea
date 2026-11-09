import type { ReactNode } from 'react'
import { Check, cx } from '@vertexidea/ui'
import styles from './media-wall.module.css'

const SPAN_RATIOS = ['3 / 4', '9 / 16', '4 / 5', '1 / 1', '3 / 5'] as const

/** Stable irregular aspect shell — shared by imagegen / videogen walls. */
export function wallAspectRatio(id: string): string {
  const hash = [...id].reduce((acc, ch) => acc + ch.charCodeAt(0), 0)
  return SPAN_RATIOS[hash % SPAN_RATIOS.length]!
}

export type MediaWallItem = {
  id: string
  title: string
  thumbUrl?: string | null
  /** CSS aspect-ratio value; defaults to wallAspectRatio(id). */
  aspectRatio?: string
  /** Top-right chip (e.g. duration, count). */
  badge?: ReactNode
  /** Secondary line under title in the scrim. */
  meta?: ReactNode
  selected?: boolean
}

export type MediaWallProps = {
  items: MediaWallItem[]
  onItemClick?: (item: MediaWallItem) => void
  renderActions?: (item: MediaWallItem) => ReactNode
  /** Show top-left check affordance for multi-select walls. */
  selectable?: boolean
  className?: string
  'aria-label'?: string
}

export function MediaWall({
  items,
  onItemClick,
  renderActions,
  selectable = false,
  className,
  'aria-label': ariaLabel,
}: MediaWallProps) {
  return (
    <div className={cx(styles.wall, className)} aria-label={ariaLabel}>
      {items.map((item) => {
        const actions = renderActions?.(item)
        const hasActs = Boolean(actions)
        return (
          <article
            key={item.id}
            className={cx(
              styles.card,
              hasActs && styles.cardHasActs,
              item.selected && styles.cardOn,
            )}
            aria-pressed={selectable ? Boolean(item.selected) : undefined}
            onClick={onItemClick ? () => onItemClick(item) : undefined}
          >
            <div
              className={styles.media}
              style={{
                aspectRatio: item.aspectRatio ?? wallAspectRatio(item.id),
              }}
            >
              {item.thumbUrl ? (
                <img
                  className={styles.mediaImg}
                  src={item.thumbUrl}
                  alt=""
                  loading="lazy"
                />
              ) : (
                <span className={styles.ph} />
              )}
              {selectable ? (
                <span
                  className={cx(
                    styles.check,
                    item.selected && styles.checkOn,
                  )}
                  aria-hidden
                >
                  {item.selected ? <Check size={12} /> : null}
                </span>
              ) : null}
              {item.badge != null && item.badge !== '' ? (
                <span className={styles.badge}>{item.badge}</span>
              ) : null}
              <div className={styles.scrim}>
                <p className={styles.title}>{item.title}</p>
                {item.meta != null && item.meta !== '' ? (
                  <span className={styles.meta}>{item.meta}</span>
                ) : null}
              </div>
              {hasActs ? (
                <div
                  className={styles.hoverActs}
                  onClick={(e) => e.stopPropagation()}
                >
                  {actions}
                </div>
              ) : null}
            </div>
          </article>
        )
      })}
    </div>
  )
}

/** Shared action button classes for MediaWall hover overlays. */
export const mediaWallAct = {
  act: styles.act,
  ghost: styles.actGhost,
  on: styles.actOn,
} as const
