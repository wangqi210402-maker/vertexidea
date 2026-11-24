import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, createIcon, IconButton, Plus, X } from '@vertexidea/ui'
import styles from './image-lightbox.module.css'

const Minus = createIcon(<path d="M5 12h14" />, 'Minus')

const MIN_SCALE = 1
const MAX_SCALE = 8
const ZOOM_STEP = 1.25
const DBL_ZOOM = 2.5

export type ImagePreview = { url: string; alt: string }

export type ImageLightboxGallery = {
  index: number
  count: number
  onStep: (delta: -1 | 1) => void
}

export type ImageLightboxProps = {
  preview: ImagePreview | null
  onClose: () => void
  /** Dialog accessible name. */
  label?: string
  /** When more than one image is open, step within that set. */
  gallery?: ImageLightboxGallery
}

type View = { scale: number; x: number; y: number }

const INITIAL_VIEW: View = { scale: 1, x: 0, y: 0 }

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

function clampView(next: View, stageW: number, stageH: number): View {
  const scale = clamp(next.scale, MIN_SCALE, MAX_SCALE)
  if (scale <= 1.001) return INITIAL_VIEW
  const maxX = (stageW * (scale - 1)) / 2 + stageW * 0.25
  const maxY = (stageH * (scale - 1)) / 2 + stageH * 0.25
  return {
    scale,
    x: clamp(next.x, -maxX, maxX),
    y: clamp(next.y, -maxY, maxY),
  }
}

function zoomAt(
  view: View,
  nextScale: number,
  originX: number,
  originY: number,
  stageW: number,
  stageH: number,
): View {
  const scale = clamp(nextScale, MIN_SCALE, MAX_SCALE)
  if (scale <= 1.001) return INITIAL_VIEW
  const ratio = scale / view.scale
  return clampView(
    {
      scale,
      x: originX - (originX - view.x) * ratio,
      y: originY - (originY - view.y) * ratio,
    },
    stageW,
    stageH,
  )
}

/**
 * Fullscreen image zoom/pan (portal to body). Sibling to VideoLightbox.
 */
export function ImageLightbox({
  preview,
  onClose,
  label = '全屏预览',
  gallery,
}: ImageLightboxProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<View>(INITIAL_VIEW)
  const viewRef = useRef(view)
  viewRef.current = view

  const dragRef = useRef<{
    pointerId: number
    startX: number
    startY: number
    originX: number
    originY: number
    moved: boolean
  } | null>(null)

  const pinchRef = useRef<{
    pointers: Map<number, { x: number; y: number }>
    startDist: number
    startView: View
    originX: number
    originY: number
  } | null>(null)

  const resetView = useCallback(() => setView(INITIAL_VIEW), [])

  const stageSize = useCallback(() => {
    const el = stageRef.current
    if (!el) return { w: 1, h: 1 }
    return { w: el.clientWidth, h: el.clientHeight }
  }, [])

  const bumpZoom = useCallback(
    (factor: number, clientX?: number, clientY?: number) => {
      const { w, h } = stageSize()
      const rect = stageRef.current?.getBoundingClientRect()
      const ox =
        clientX != null && rect ? clientX - rect.left - w / 2 : 0
      const oy =
        clientY != null && rect ? clientY - rect.top - h / 2 : 0
      setView((v) => zoomAt(v, v.scale * factor, ox, oy, w, h))
    },
    [stageSize],
  )

  const bumpZoomRef = useRef(bumpZoom)
  bumpZoomRef.current = bumpZoom

  const previewUrl = preview?.url ?? ''
  const galleryCount = gallery && gallery.count > 1 ? gallery.count : 0
  const galleryIndex = gallery?.index ?? 0
  const onStepRef = useRef(gallery?.onStep)
  onStepRef.current = gallery?.onStep

  useEffect(() => {
    setView(INITIAL_VIEW)
  }, [previewUrl])

  useEffect(() => {
    if (!preview) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [preview])

  useEffect(() => {
    if (!preview) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
        return
      }
      if (galleryCount > 1 && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault()
        const delta = event.key === 'ArrowLeft' ? -1 : 1
        const next = galleryIndex + delta
        if (next >= 0 && next < galleryCount) onStepRef.current?.(delta)
        return
      }
      if (event.key === '+' || event.key === '=') {
        event.preventDefault()
        bumpZoomRef.current(ZOOM_STEP)
        return
      }
      if (event.key === '-' || event.key === '_') {
        event.preventDefault()
        bumpZoomRef.current(1 / ZOOM_STEP)
        return
      }
      if (event.key === '0') {
        event.preventDefault()
        resetView()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [galleryCount, galleryIndex, onClose, preview, resetView])

  // Non-passive so preventDefault can block page scroll while zooming.
  useEffect(() => {
    if (!preview) return
    const el = stageRef.current
    if (!el) return
    const onWheelNative = (event: WheelEvent) => {
      event.preventDefault()
      const factor = event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP
      bumpZoomRef.current(factor, event.clientX, event.clientY)
    }
    el.addEventListener('wheel', onWheelNative, { passive: false })
    return () => el.removeEventListener('wheel', onWheelNative)
  }, [preview, previewUrl])

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const stage = stageRef.current
    if (!stage) return

    if (event.pointerType === 'touch') {
      const pinch = pinchRef.current ?? {
        pointers: new Map(),
        startDist: 0,
        startView: { ...viewRef.current },
        originX: 0,
        originY: 0,
      }
      pinch.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (pinch.pointers.size === 2) {
        const pts = [...pinch.pointers.values()]
        const a = pts[0]!
        const b = pts[1]!
        pinch.startDist = Math.hypot(b.x - a.x, b.y - a.y) || 1
        pinch.startView = { ...viewRef.current }
        const rect = stage.getBoundingClientRect()
        pinch.originX = (a.x + b.x) / 2 - rect.left - rect.width / 2
        pinch.originY = (a.y + b.y) / 2 - rect.top - rect.height / 2
        dragRef.current = null
      } else if (pinch.pointers.size === 1 && viewRef.current.scale > 1.001) {
        dragRef.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          originX: viewRef.current.x,
          originY: viewRef.current.y,
          moved: false,
        }
      }
      pinchRef.current = pinch
      stage.setPointerCapture(event.pointerId)
      return
    }

    if (viewRef.current.scale <= 1.001) return
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: viewRef.current.x,
      originY: viewRef.current.y,
      moved: false,
    }
    stage.setPointerCapture(event.pointerId)
  }, [])

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const pinch = pinchRef.current
      if (pinch?.pointers.has(event.pointerId)) {
        pinch.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
        if (pinch.pointers.size >= 2) {
          const pts = [...pinch.pointers.values()]
          const a = pts[0]!
          const b = pts[1]!
          const dist = Math.hypot(b.x - a.x, b.y - a.y) || 1
          const { w, h } = stageSize()
          setView(
            zoomAt(
              pinch.startView,
              pinch.startView.scale * (dist / pinch.startDist),
              pinch.originX,
              pinch.originY,
              w,
              h,
            ),
          )
          return
        }
      }

      const drag = dragRef.current
      if (!drag || drag.pointerId !== event.pointerId) return
      const dx = event.clientX - drag.startX
      const dy = event.clientY - drag.startY
      if (Math.hypot(dx, dy) > 3) drag.moved = true
      const { w, h } = stageSize()
      setView(
        clampView(
          {
            scale: viewRef.current.scale,
            x: drag.originX + dx,
            y: drag.originY + dy,
          },
          w,
          h,
        ),
      )
    },
    [stageSize],
  )

  const endPointer = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const pinch = pinchRef.current
    if (pinch?.pointers.has(event.pointerId)) {
      pinch.pointers.delete(event.pointerId)
      if (pinch.pointers.size === 0) pinchRef.current = null
    }
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null
    }
    try {
      stageRef.current?.releasePointerCapture(event.pointerId)
    } catch {
      /* already released */
    }
  }, [])

  const onDoubleClick = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      event.preventDefault()
      const { w, h } = stageSize()
      const rect = stageRef.current?.getBoundingClientRect()
      if (!rect) return
      const ox = event.clientX - rect.left - w / 2
      const oy = event.clientY - rect.top - h / 2
      setView((v) => {
        if (v.scale > 1.05) return INITIAL_VIEW
        return zoomAt(v, DBL_ZOOM, ox, oy, w, h)
      })
    },
    [stageSize],
  )

  const onStageClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (event.target !== event.currentTarget) return
      if (view.scale > 1.001) {
        resetView()
        return
      }
      onClose()
    },
    [onClose, resetView, view.scale],
  )

  if (!preview) return null

  const pct = Math.round(view.scale * 100)
  const canZoomOut = view.scale > MIN_SCALE + 0.001
  const canZoomIn = view.scale < MAX_SCALE - 0.001
  const grabbing = view.scale > 1.001
  const showNav = galleryCount > 1 && gallery != null
  const atStart = galleryIndex <= 0
  const atEnd = galleryIndex >= galleryCount - 1

  const stepBy = (delta: -1 | 1) => (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    if (delta < 0 && atStart) return
    if (delta > 0 && atEnd) return
    gallery?.onStep(delta)
  }

  // Must portal to body: shell page-transition keeps `transform` on ancestors
  // (vi-fade-up fill-mode), which makes `position:fixed` cover only the main
  // pane — zoom then looks half-off-screen under the sidebar.
  return createPortal(
    <div
      className={styles.viewer}
      role="dialog"
      aria-modal="true"
      aria-label={label}
    >
      <header className={styles.viewerBar}>
        <div className={styles.viewerTools} role="group" aria-label="缩放">
          <IconButton
            icon={Minus}
            aria-label="缩小"
            disabled={!canZoomOut}
            onClick={() => bumpZoom(1 / ZOOM_STEP)}
          />
          <button
            type="button"
            className={styles.viewerPct}
            aria-label="重置缩放"
            title="重置为 100%"
            onClick={resetView}
          >
            {pct}%
          </button>
          <IconButton
            icon={Plus}
            aria-label="放大"
            disabled={!canZoomIn}
            onClick={() => bumpZoom(ZOOM_STEP)}
          />
        </div>
        {showNav ? (
          <span className={styles.viewerCount} aria-live="polite">
            {galleryIndex + 1} / {galleryCount}
          </span>
        ) : null}
        <span className={styles.viewerHint}>滚轮缩放 · 拖拽平移 · 双击切换</span>
        <IconButton
          className={styles.viewerClose}
          icon={X}
          aria-label="关闭预览"
          autoFocus
          onClick={onClose}
        />
      </header>

      <div
        ref={stageRef}
        className={`${styles.viewerStage} ${grabbing ? styles.viewerStageGrab : ''}`}
        onClick={onStageClick}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onDoubleClick={onDoubleClick}
      >
        {showNav ? (
          <>
            <button
              type="button"
              className={atStart ? `${styles.viewerNav} ${styles.viewerNavOff} ${styles.viewerNavPrev}` : `${styles.viewerNav} ${styles.viewerNavPrev}`}
              aria-label="上一张"
              aria-disabled={atStart}
              onPointerDown={(event) => event.stopPropagation()}
              onDoubleClick={(event) => event.stopPropagation()}
              onClick={stepBy(-1)}
            >
              <ChevronLeft size={22} aria-hidden />
            </button>
            <button
              type="button"
              className={atEnd ? `${styles.viewerNav} ${styles.viewerNavOff} ${styles.viewerNavNext}` : `${styles.viewerNav} ${styles.viewerNavNext}`}
              aria-label="下一张"
              aria-disabled={atEnd}
              onPointerDown={(event) => event.stopPropagation()}
              onDoubleClick={(event) => event.stopPropagation()}
              onClick={stepBy(1)}
            >
              <ChevronRight size={22} aria-hidden />
            </button>
          </>
        ) : null}
        <img
          className={styles.viewerImg}
          src={preview.url}
          alt={preview.alt}
          draggable={false}
          style={{
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
          }}
          onClick={(e) => e.stopPropagation()}
          onDragStart={(e) => e.preventDefault()}
        />
      </div>
    </div>,
    document.body,
  )
}
