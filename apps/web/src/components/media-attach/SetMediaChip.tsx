import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type SVGProps,
  type PointerEvent,
} from 'react'
import { Image, X, cx } from '@vertexidea/ui'
import { mediaThumbUrl, type MediaRef } from './media-ref'
import styles from './media-attach.module.css'

type IconType = ComponentType<SVGProps<SVGSVGElement> & { size?: number }>

/** Linger so pointer can travel chip → strip across the visual gap. */
const PREVIEW_CLOSE_MS = 280

export type SetMediaChipProps = {
  label: string
  cover: MediaRef
  members: MediaRef[]
  name: string
  onOpen: () => void
  onClear: () => void
  icon?: IconType
}

/**
 * Product-set chip for composer attach strip.
 * Count badge top-right; hover shows one-row horizontal strip (drag to scroll).
 */
export function SetMediaChip({
  label,
  cover,
  members,
  name,
  onOpen,
  onClear,
  icon: Icon = Image,
}: SetMediaChipProps) {
  const chipSrc = mediaThumbUrl(cover) || mediaThumbUrl(members[0]!)
  const count = members.length
  const stripRef = useRef<HTMLDivElement>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const drag = useRef<{ active: boolean; x: number; scroll: number }>({
    active: false,
    x: 0,
    scroll: 0,
  })

  useEffect(() => {
    return () => {
      if (closeTimer.current) clearTimeout(closeTimer.current)
    }
  }, [])

  const openPreview = () => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
    setPreviewOpen(true)
  }

  const scheduleClosePreview = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current)
    closeTimer.current = setTimeout(() => {
      closeTimer.current = null
      setPreviewOpen(false)
    }, PREVIEW_CLOSE_MS)
  }

  const onStripPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const el = stripRef.current
    if (!el) return
    openPreview()
    drag.current = {
      active: true,
      x: e.clientX,
      scroll: el.scrollLeft,
    }
    el.setPointerCapture(e.pointerId)
  }

  const onStripPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const el = stripRef.current
    if (!el || !drag.current.active) return
    const dx = e.clientX - drag.current.x
    el.scrollLeft = drag.current.scroll - dx
  }

  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current.active) return
    drag.current.active = false
    try {
      stripRef.current?.releasePointerCapture(e.pointerId)
    } catch {
      /* already released */
    }
  }

  return (
    <div
      className={cx(
        styles.attachItem,
        styles.setChipItem,
        previewOpen && styles.setChipOpen,
      )}
      onMouseEnter={openPreview}
      onMouseLeave={scheduleClosePreview}
    >
      <button
        type="button"
        className={cx(styles.attach, styles.attachHas)}
        onClick={onOpen}
        title={label}
        aria-label={`${label}已选套图「${name}」，共 ${count} 张`}
      >
        {chipSrc ? (
          <img src={chipSrc} alt="" draggable={false} />
        ) : (
          <span className={styles.attachMeta}>
            <Icon size={14} />
          </span>
        )}
        <span className={styles.attachSlotTag} aria-hidden>
          {label}
        </span>
        <span className={styles.setCountBadge} aria-hidden>
          {count}
        </span>
        <span
          className={styles.attachClear}
          role="button"
          tabIndex={0}
          aria-label={`清除${label}`}
          onClick={(e) => {
            e.stopPropagation()
            onClear()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              e.stopPropagation()
              onClear()
            }
          }}
        >
          <X size={12} />
        </span>
      </button>
      {count > 0 ? (
        <div
          className={styles.setPreview}
          aria-hidden
          onClick={(e) => e.stopPropagation()}
        >
          <div
            ref={stripRef}
            className={styles.setPreviewStrip}
            onPointerDown={onStripPointerDown}
            onPointerMove={onStripPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            {members.map((m) => {
              const src = mediaThumbUrl(m)
              return src ? (
                <img key={m.id} src={src} alt="" draggable={false} />
              ) : null
            })}
          </div>
        </div>
      ) : null}
    </div>
  )
}
