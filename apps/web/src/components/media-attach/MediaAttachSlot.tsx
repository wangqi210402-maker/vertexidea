import {
  useRef,
  useState,
  type ComponentType,
  type DragEvent,
  type SVGProps,
  type SyntheticEvent,
} from 'react'
import { Plus, X, cx } from '@vertexidea/ui'
import { mediaThumbUrl, type MediaRef } from './media-ref'
import styles from './media-attach.module.css'

const ATTACH_DRAG_MIME = 'application/x-vi-attach'

type AttachDragPayload = {
  group: string
  slotId: string
  index: number
  asset: MediaRef
}

/** Same-document drag payload — custom MIME types are flaky in dragover.types. */
let activeAttachDrag: AttachDragPayload | null = null

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function playMuted(el: HTMLVideoElement) {
  el.muted = true
  void el.play().catch(() => {})
}

function formatClock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

function readAttachDrag(data: DataTransfer | null): AttachDragPayload | null {
  if (activeAttachDrag) return activeAttachDrag
  if (!data) return null
  const raw = data.getData(ATTACH_DRAG_MIME)
  if (!raw) return null
  try {
    return JSON.parse(raw) as AttachDragPayload
  } catch {
    return null
  }
}

type IconType = ComponentType<SVGProps<SVGSVGElement> & { size?: number }>

export type MediaAttachSlotProps = {
  label: string
  icon: IconType
  assets: MediaRef[]
  onOpen: () => void
  onRemove: (id: string) => void
  /** When true, only one asset — add button hidden once filled. */
  single?: boolean
  /** Pin cover crops to the top so a full-body photo keeps the face. */
  alignTop?: boolean
  video?: boolean
  /** Fired when a video element reports its real duration. */
  onDurationMs?: (id: string, durationMs: number) => void
  /**
   * Hide the add tile once `assets.length >= max`.
   * Ignored when `single` (implicit max = 1).
   */
  max?: number
  /**
   * 1-based index offset for multi-slot badges (e.g. effect=图1 → products start at 2).
   * When set, filled thumbs show 图{n} chips.
   */
  indexOffset?: number
  /**
   * Reorder within this slot. Enables drag when assets.length > 1.
   */
  onReorder?: (fromIndex: number, toIndex: number) => void
  /**
   * Stable id for cross-slot drag (e.g. "product"). Required with dragGroup.
   */
  slotId?: string
  /**
   * Shared strip group. Same-group drops can move an asset into this slot.
   */
  dragGroup?: string
  /**
   * Accept an asset dragged from another slot in the same dragGroup.
   * Parent should remove it from the source slot.
   */
  onReceive?: (asset: MediaRef, fromSlotId: string) => void
}

function FilledAttach({
  asset,
  index,
  label,
  icon: Icon,
  badge,
  chipSrc,
  previewSrc,
  video,
  canDrag,
  dropHighlight,
  onOpen,
  onRemove,
  onDurationMs,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  onDragLeave,
}: {
  asset: MediaRef
  index: number
  label: string
  icon: IconType
  badge: string | null
  chipSrc: string
  previewSrc: string
  video: boolean
  canDrag: boolean
  dropHighlight: boolean
  onOpen: () => void
  onRemove: (id: string) => void
  onDurationMs?: (id: string, durationMs: number) => void
  onDragStart: (e: DragEvent, index: number) => void
  onDragEnd: () => void
  onDragOver: (e: DragEvent, index: number) => void
  onDrop: (e: DragEvent, index: number) => void
  onDragLeave: () => void
}) {
  const known =
    asset.durationMs != null && asset.durationMs > 0
      ? formatClock(asset.durationMs)
      : null
  const [probed, setProbed] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const suppressClick = useRef(false)
  const clock = video ? (known ?? probed) : null
  const chipRef = useRef<HTMLVideoElement>(null)
  const previewRef = useRef<HTMLVideoElement>(null)
  const motionOk = video && !prefersReducedMotion()

  const onMeta = (e: SyntheticEvent<HTMLVideoElement>) => {
    const d = e.currentTarget.duration
    if (Number.isFinite(d) && d > 0) {
      const durationMs = Math.round(d * 1000)
      setProbed(formatClock(durationMs))
      onDurationMs?.(asset.id, durationMs)
    }
    if (motionOk && e.currentTarget === chipRef.current) playMuted(e.currentTarget)
  }

  return (
    <div
      className={cx(
        styles.attachItem,
        dropHighlight && styles.attachItemDrop,
        dragging && styles.attachItemDragging,
      )}
      draggable={canDrag}
      onDragStart={(e) => {
        if (!canDrag) return
        suppressClick.current = false
        setDragging(true)
        onDragStart(e, index)
      }}
      onDragEnd={() => {
        setDragging(false)
        onDragEnd()
        // Click fires after dragend in some browsers — swallow one open.
        suppressClick.current = true
        window.setTimeout(() => {
          suppressClick.current = false
        }, 0)
      }}
      onDragOver={(e) => onDragOver(e, index)}
      onDrop={(e) => onDrop(e, index)}
      onDragLeave={onDragLeave}
      onPointerEnter={() => {
        const preview = previewRef.current
        const chip = chipRef.current
        if (!preview || !motionOk) return
        if (chip && Number.isFinite(chip.currentTime)) {
          preview.currentTime = chip.currentTime
        }
        playMuted(preview)
      }}
      onPointerLeave={() => previewRef.current?.pause()}
    >
      <button
        type="button"
        className={cx(styles.attach, styles.attachHas, video && styles.attachVideo)}
        onClick={() => {
          if (suppressClick.current) return
          onOpen()
        }}
        title={label}
        aria-label={
          clock
            ? `${label}${badge ? ` ${badge}` : ''}已选，${clock}`
            : `${label}${badge ? ` ${badge}` : ''}已选`
        }
      >
        {video && (asset.url || chipSrc) ? (
          <video
            ref={chipRef}
            src={asset.url || chipSrc}
            muted
            loop
            playsInline
            autoPlay={motionOk}
            preload={motionOk ? 'auto' : 'metadata'}
            draggable={false}
            onLoadedMetadata={onMeta}
          />
        ) : chipSrc ? (
          <img src={chipSrc} alt="" draggable={false} />
        ) : (
          <span className={styles.attachMeta}>
            <Icon size={14} />
          </span>
        )}
        <span className={styles.attachSlotTag} aria-hidden>
          {label}
        </span>
        {badge ? (
          <span className={styles.attachBadge} aria-hidden>
            {badge}
          </span>
        ) : null}
        {clock ? (
          <span className={styles.attachDuration}>{clock}</span>
        ) : null}
        <span
          className={styles.attachClear}
          role="button"
          tabIndex={0}
          aria-label={`清除${label}`}
          onClick={(e) => {
            e.stopPropagation()
            onRemove(asset.id)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              e.stopPropagation()
              onRemove(asset.id)
            }
          }}
        >
          <X size={12} />
        </span>
      </button>
      {previewSrc ? (
        <div className={styles.attachPreview} aria-hidden>
          {video ? (
            <video
              ref={previewRef}
              src={previewSrc}
              muted
              loop
              playsInline
              preload="metadata"
            />
          ) : (
            <img src={previewSrc} alt="" />
          )}
          <span className={styles.previewSlotTag}>{label}</span>
          {clock ? (
            <span className={styles.previewDuration}>{clock}</span>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

export function MediaAttachSlot({
  label,
  icon: Icon,
  assets,
  onOpen,
  onRemove,
  single = false,
  alignTop = false,
  video = false,
  max,
  indexOffset,
  onDurationMs,
  onReorder,
  slotId,
  dragGroup,
  onReceive,
}: MediaAttachSlotProps) {
  const atCap = single
    ? assets.length >= 1
    : typeof max === 'number' && max >= 1 && assets.length >= max
  const showAdd = !atCap
  const addLabel = !single && assets.length > 0 ? '添加' : label
  const resolvedSlotId = slotId ?? label
  const canDragItems =
    Boolean(onReorder && assets.length > 1) ||
    Boolean(dragGroup && onReceive)
  const [dropIndex, setDropIndex] = useState<number | null>(null)
  const [dropOnAdd, setDropOnAdd] = useState(false)
  const dragIndexRef = useRef<number | null>(null)

  const acceptPayload = (payload: AttachDragPayload | null): boolean => {
    if (!payload || !dragGroup) return false
    if (payload.group !== dragGroup) return false
    if (payload.slotId === resolvedSlotId) return Boolean(onReorder)
    if (!onReceive) return false
    if (video && payload.asset.kind !== 'video') return false
    if (!video && payload.asset.kind === 'video') return false
    if (atCap && payload.slotId !== resolvedSlotId) return false
    return true
  }

  const onItemDragStart = (e: DragEvent, index: number) => {
    if (!canDragItems) {
      e.preventDefault()
      return
    }
    const asset = assets[index]
    if (!asset) {
      e.preventDefault()
      return
    }
    dragIndexRef.current = index
    const payload: AttachDragPayload = {
      group: dragGroup ?? `local:${resolvedSlotId}`,
      slotId: resolvedSlotId,
      index,
      asset,
    }
    activeAttachDrag = payload
    e.dataTransfer.setData(ATTACH_DRAG_MIME, JSON.stringify(payload))
    e.dataTransfer.effectAllowed = 'move'
  }

  const onItemDragEnd = () => {
    activeAttachDrag = null
    dragIndexRef.current = null
    setDropIndex(null)
    setDropOnAdd(false)
  }

  const onItemDragOver = (e: DragEvent, index: number) => {
    if (!acceptPayload(activeAttachDrag ?? readAttachDrag(e.dataTransfer))) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setDropIndex(index)
    setDropOnAdd(false)
  }

  const onItemDrop = (e: DragEvent, index: number) => {
    e.preventDefault()
    setDropIndex(null)
    setDropOnAdd(false)
    const payload = readAttachDrag(e.dataTransfer)
    if (!acceptPayload(payload) || !payload) return

    if (payload.slotId === resolvedSlotId) {
      if (onReorder && payload.index !== index) {
        onReorder(payload.index, index)
      }
      return
    }
    onReceive?.(payload.asset, payload.slotId)
  }

  const onAddDragOver = (e: DragEvent) => {
    if (!acceptPayload(activeAttachDrag ?? readAttachDrag(e.dataTransfer))) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setDropOnAdd(true)
    setDropIndex(null)
  }

  const onAddDrop = (e: DragEvent) => {
    e.preventDefault()
    setDropOnAdd(false)
    const payload = readAttachDrag(e.dataTransfer)
    if (!acceptPayload(payload) || !payload) return
    if (payload.slotId === resolvedSlotId) {
      if (onReorder && assets.length > 0) {
        onReorder(payload.index, assets.length - 1)
      }
      return
    }
    onReceive?.(payload.asset, payload.slotId)
  }

  return (
    <div
      className={cx(styles.attachGroup, alignTop && styles.attachAlignTop)}
      data-slot={label}
      data-slot-id={resolvedSlotId}
      onDragOver={(e) => {
        // Allow dropping onto empty/single gap area of the group.
        const payload = activeAttachDrag ?? readAttachDrag(e.dataTransfer)
        if (!acceptPayload(payload)) return
        if (payload?.slotId === resolvedSlotId) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
      }}
      onDrop={(e) => {
        if (e.defaultPrevented) return
        const payload = readAttachDrag(e.dataTransfer)
        if (!acceptPayload(payload) || !payload) return
        if (payload.slotId === resolvedSlotId) return
        e.preventDefault()
        onReceive?.(payload.asset, payload.slotId)
      }}
    >
      {assets.map((asset, i) => {
        const badge =
          typeof indexOffset === 'number' ? `图${indexOffset + i}` : null
        const chipSrc = mediaThumbUrl(asset)
        // Hover / chip previews use WebP thumb; jobs still consume asset.url.
        const previewSrc = video
          ? (asset.url || chipSrc).trim()
          : chipSrc
        return (
          <FilledAttach
            key={asset.id}
            asset={asset}
            index={i}
            label={label}
            icon={Icon}
            badge={badge}
            chipSrc={chipSrc}
            previewSrc={previewSrc}
            video={video}
            canDrag={canDragItems}
            dropHighlight={dropIndex === i}
            onOpen={onOpen}
            onRemove={onRemove}
            onDurationMs={onDurationMs}
            onDragStart={onItemDragStart}
            onDragEnd={onItemDragEnd}
            onDragOver={onItemDragOver}
            onDrop={onItemDrop}
            onDragLeave={() => setDropIndex(null)}
          />
        )
      })}
      {showAdd ? (
        <button
          type="button"
          className={cx(styles.attach, dropOnAdd && styles.attachDropTarget)}
          onClick={onOpen}
          onDragOver={onAddDragOver}
          onDragLeave={() => setDropOnAdd(false)}
          onDrop={onAddDrop}
          aria-label={
            !single && assets.length > 0
              ? `继续添加${label}`
              : `选择或上传${label}`
          }
        >
          <span className={styles.attachMeta}>
            {!single && assets.length > 0 ? (
              <Plus size={14} />
            ) : (
              <Icon size={14} />
            )}
            <span>{addLabel}</span>
          </span>
        </button>
      ) : null}
    </div>
  )
}
