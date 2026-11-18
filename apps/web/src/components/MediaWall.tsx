import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Check, cx } from '@vertexidea/ui'
import { forgetSignedMediaUrl } from '../lib/signed-url-cache'
import styles from './media-wall.module.css'
import { previewGate } from './preview-gate'
import { previewMediaCache } from './preview-media-cache'
import { SignedMediaImg } from './SignedMediaImg'

/** Hung thumbnail: give up this attempt and try again. Above observed TOS p99 (~4s). */
const THUMB_STALL_MS = 12_000
/** A denied or missing object must not remount the tile forever. */
const MAX_THUMB_ATTEMPTS = 3

function thumbRetryDelayMs(attempt: number): number {
  return Math.min(16_000, 500 * 2 ** Math.min(Math.max(attempt, 0), 5))
}

/** Scrollport that actually moves these cards. Viewport root misses nested overflow. */
function nearestScrollRoot(el: HTMLElement): Element | null {
  let node = el.parentElement
  while (node && node !== document.documentElement) {
    const style = getComputedStyle(node)
    const mode = style.overflowY === 'visible' ? style.overflow : style.overflowY
    if (
      (mode === 'auto' || mode === 'scroll' || mode === 'overlay') &&
      node.scrollHeight > node.clientHeight + 1
    ) {
      return node
    }
    node = node.parentElement
  }
  return null
}

const SPAN_RATIOS = ['3 / 4', '9 / 16', '4 / 5', '1 / 1', '3 / 5'] as const
const HOVER_DEBOUNCE_MS = 80

/** Catalog grid walls (library + template-center image sets). */
export const CATALOG_WALL_ASPECT = '4 / 5'

/** Stable irregular aspect shell — shared by imagegen / videogen walls. */
export function wallAspectRatio(id: string): string {
  const hash = [...id].reduce((acc, ch) => acc + ch.charCodeAt(0), 0)
  return SPAN_RATIOS[hash % SPAN_RATIOS.length]!
}

export type MediaWallVariant = 'masonry' | 'grid'

export type MediaWallBadgeTone = 'neutral' | 'warn'

export type MediaWallItem = {
  id: string
  title: string
  /** WebP / preview URL only — never original (MEDIA_THUMBS.md). */
  thumbUrl?: string | null
  /** Tenant thumb object key — stabilizes signed URL reuse via SignedMediaImg. */
  thumbObjectKey?: string | null
  /** Progressive preview MP4 for hover stream (video templates). */
  previewVideoUrl?: string | null
  mediaKind?: 'image' | 'video'
  /** CSS aspect-ratio value; defaults to wallAspectRatio(id). */
  aspectRatio?: string
  /** Corner chip (e.g. duration, 可引用). */
  badge?: ReactNode
  /** Default `end` (top-right). Library ready chips use `start`. */
  badgePlacement?: 'start' | 'end'
  badgeTone?: MediaWallBadgeTone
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
  /**
   * `masonry` — CSS columns (imagegen / videogen).
   * `grid` — equal cells (library / template-center image sets).
   */
  variant?: MediaWallVariant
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
  const mediaRef = useRef<HTMLDivElement>(null)
  const loadedRef = useRef(false)
  const retryTimer = useRef<number | null>(null)
  const [near, setNear] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const enterTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [playing, setPlaying] = useState(false)
  const [probedBadge, setProbedBadge] = useState('')
  const badgePlacement = item.badgePlacement ?? 'end'
  const badgeTone = item.badgeTone ?? 'neutral'
  const hasBadge = item.badge != null && item.badge !== ''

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
      if (retryTimer.current != null) window.clearTimeout(retryTimer.current)
      if (previewUrl) {
        previewGate.release(item.id)
        previewMediaCache.releasePlay(previewUrl)
      }
    }
  }, [item.id, previewUrl])

  // Native loading=lazy never fetches an absolutely positioned img inside
  // overflow:hidden (Edge leaves the placeholder up). Watch the sized box.
  useEffect(() => {
    const el = mediaRef.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true)
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true)
      },
      { root: nearestScrollRoot(el), rootMargin: '800px 0px', threshold: 0 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!near || hasBadge || !previewUrl) return
    let cancelled = false
    const video = document.createElement('video')
    video.preload = 'metadata'
    video.muted = true
    const finish = () => {
      video.onloadedmetadata = null
      video.onerror = null
      video.removeAttribute('src')
      video.load()
    }
    video.onloadedmetadata = () => {
      const duration = video.duration
      finish()
      if (cancelled || !Number.isFinite(duration) || duration <= 0) return
      const total = Math.max(1, Math.round(duration))
      const m = Math.floor(total / 60)
      const s = total % 60
      setProbedBadge(`${m}:${String(s).padStart(2, '0')}`)
    }
    video.onerror = () => finish()
    video.src = previewUrl
    return () => {
      cancelled = true
      finish()
    }
  }, [near, hasBadge, previewUrl])

  const scheduleRetry = useEffectEvent((delay: number) => {
    if (loadedRef.current || retryTimer.current != null) return
    if (attempt >= MAX_THUMB_ATTEMPTS) return
    forgetSignedMediaUrl(item.thumbObjectKey)
    retryTimer.current = window.setTimeout(() => {
      retryTimer.current = null
      if (loadedRef.current) return
      loadedRef.current = false
      setAttempt((n) => n + 1)
    }, delay)
  })

  useEffect(() => {
    if (!near) return
    const stall = window.setTimeout(() => scheduleRetry(0), THUMB_STALL_MS)
    return () => window.clearTimeout(stall)
  }, [near, attempt])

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
        ref={mediaRef}
        className={styles.media}
        style={{
          aspectRatio: item.aspectRatio ?? wallAspectRatio(item.id),
        }}
      >
        {near && (item.thumbUrl || item.thumbObjectKey) ? (
          <SignedMediaImg
            key={attempt}
            objectKey={item.thumbObjectKey}
            src={item.thumbUrl}
            alt=""
            loading="eager"
            className={cx(styles.mediaImg, playing && styles.mediaImgDim)}
            fallback={<span className={styles.ph} />}
            onLoad={() => {
              loadedRef.current = true
            }}
            onError={() => scheduleRetry(thumbRetryDelayMs(attempt))}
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
        {hasBadge || probedBadge ? (
          <span
            className={cx(
              styles.badge,
              badgePlacement === 'start' && styles.badgeStart,
              badgeTone === 'warn' && styles.badgeWarn,
            )}
          >
            {hasBadge ? item.badge : probedBadge}
          </span>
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
  variant = 'masonry',
  className,
  'aria-label': ariaLabel,
}: MediaWallProps) {
  return (
    <div
      className={cx(
        styles.wall,
        variant === 'grid' && styles.wallGrid,
        className,
      )}
      aria-label={ariaLabel}
    >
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
  danger: styles.actDanger,
  on: styles.actOn,
} as const
