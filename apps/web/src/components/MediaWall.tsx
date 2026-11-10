import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Check, cx } from '@vertexidea/ui'
import styles from './media-wall.module.css'
import { previewGate } from './preview-gate'
import { previewMediaCache } from './preview-media-cache'

const SPAN_RATIOS = ['3 / 4', '9 / 16', '4 / 5', '1 / 1', '3 / 5'] as const
const HOVER_DEBOUNCE_MS = 80

/** Stable irregular aspect shell — shared by imagegen / videogen walls. */
export function wallAspectRatio(id: string): string {
  const hash = [...id].reduce((acc, ch) => acc + ch.charCodeAt(0), 0)
  return SPAN_RATIOS[hash % SPAN_RATIOS.length]!
}

export type MediaWallItem = {
  id: string
  title: string
  thumbUrl?: string | null
  /** Progressive preview MP4 for hover stream (video templates). */
  previewVideoUrl?: string | null
  mediaKind?: 'image' | 'video'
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
  onItemDoubleClick?: (item: MediaWallItem) => void
  renderActions?: (item: MediaWallItem) => ReactNode
  /** Show top-left check affordance for multi-select walls. */
  selectable?: boolean
  className?: string
  'aria-label'?: string
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function MediaWallCard({
  item,
  actions,
  selectable,
  onItemClick,
  onItemDoubleClick,
}: {
  item: MediaWallItem
  actions: ReactNode
  selectable: boolean
  onItemClick?: (item: MediaWallItem) => void
  onItemDoubleClick?: (item: MediaWallItem) => void
}) {
  const hasActs = Boolean(actions)
  const previewUrl = item.previewVideoUrl?.trim() || ''
  const hostRef = useRef<HTMLDivElement>(null)
  const enterTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [playing, setPlaying] = useState(false)

  const stopPreview = useEffectEvent(() => {
    if (enterTimer.current) {
      clearTimeout(enterTimer.current)
      enterTimer.current = null
    }
    if (!previewUrl) return
    previewGate.release(item.id)
    previewMediaCache.releasePlay(previewUrl)
    setPlaying(false)
  })

  const startPreview = useEffectEvent(async () => {
    if (!previewUrl || prefersReducedMotion()) return
    previewGate.claim(item.id)
    const video = previewMediaCache.acquire(previewUrl)
    const host = hostRef.current
    if (host && video.parentElement !== host) {
      host.replaceChildren(video)
    }
    video.className = styles.mediaVideo ?? ''
    video.muted = true
    try {
      await video.play()
      setPlaying(true)
      previewMediaCache.touch(previewUrl)
    } catch {
      setPlaying(false)
    }
  })

  useEffect(() => {
    return previewGate.subscribe((activeId) => {
      if (activeId !== item.id && previewUrl) {
        previewMediaCache.releasePlay(previewUrl)
        setPlaying(false)
      }
    })
  }, [item.id, previewUrl])

  useEffect(() => {
    return () => {
      if (enterTimer.current) clearTimeout(enterTimer.current)
      if (previewUrl) {
        previewGate.release(item.id)
        previewMediaCache.releasePlay(previewUrl)
      }
    }
  }, [item.id, previewUrl])

  const onEnter = () => {
    if (!previewUrl || prefersReducedMotion()) return
    if (enterTimer.current) clearTimeout(enterTimer.current)
    enterTimer.current = setTimeout(() => {
      enterTimer.current = null
      void startPreview()
    }, HOVER_DEBOUNCE_MS)
  }

  const onLeave = () => {
    stopPreview()
  }

  return (
    <article
      className={cx(
        styles.card,
        hasActs && styles.cardHasActs,
        item.selected && styles.cardOn,
        playing && styles.cardPlaying,
      )}
      aria-pressed={selectable ? Boolean(item.selected) : undefined}
      onClick={onItemClick ? () => onItemClick(item) : undefined}
      onDoubleClick={
        onItemDoubleClick ? () => onItemDoubleClick(item) : undefined
      }
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
    >
      <div
        className={styles.media}
        style={{
          aspectRatio: item.aspectRatio ?? wallAspectRatio(item.id),
        }}
      >
        {item.thumbUrl ? (
          <img
            className={cx(styles.mediaImg, playing && styles.mediaImgDim)}
            src={item.thumbUrl}
            alt=""
            loading="lazy"
          />
        ) : (
          <span className={styles.ph} />
        )}
        {previewUrl ? (
          <div
            ref={hostRef}
            className={cx(styles.mediaVideoHost, playing && styles.mediaVideoOn)}
            aria-hidden
          />
        ) : null}
        {selectable ? (
          <span
            className={cx(styles.check, item.selected && styles.checkOn)}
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
            onDoubleClick={(e) => e.stopPropagation()}
          >
            {actions}
          </div>
        ) : null}
      </div>
    </article>
  )
}

export function MediaWall({
  items,
  onItemClick,
  onItemDoubleClick,
  renderActions,
  selectable = false,
  className,
  'aria-label': ariaLabel,
}: MediaWallProps) {
  return (
    <div className={cx(styles.wall, className)} aria-label={ariaLabel}>
      {items.map((item) => (
        <MediaWallCard
          key={item.id}
          item={item}
          actions={renderActions?.(item)}
          selectable={selectable}
          onItemClick={onItemClick}
          onItemDoubleClick={onItemDoubleClick}
        />
      ))}
    </div>
  )
}

/** Shared action button classes for MediaWall hover overlays. */
export const mediaWallAct = {
  act: styles.act,
  ghost: styles.actGhost,
  on: styles.actOn,
} as const
