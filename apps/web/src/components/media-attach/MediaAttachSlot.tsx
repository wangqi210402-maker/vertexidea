import {
  useRef,
  useState,
  type ComponentType,
  type SVGProps,
  type SyntheticEvent,
} from 'react'
import { Plus, X, cx } from '@vertexidea/ui'
import { mediaThumbUrl, type MediaRef } from './media-ref'
import styles from './media-attach.module.css'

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
}

function FilledAttach({
  asset,
  label,
  icon: Icon,
  badge,
  chipSrc,
  previewSrc,
  video,
  onOpen,
  onRemove,
  onDurationMs,
}: {
  asset: MediaRef
  label: string
  icon: IconType
  badge: string | null
  chipSrc: string
  previewSrc: string
  video: boolean
  onOpen: () => void
  onRemove: (id: string) => void
  onDurationMs?: (id: string, durationMs: number) => void
}) {
  const known =
    asset.durationMs != null && asset.durationMs > 0
      ? formatClock(asset.durationMs)
      : null
  const [probed, setProbed] = useState<string | null>(null)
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
      className={styles.attachItem}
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
        onClick={onOpen}
        aria-label={
          clock
            ? `${badge ?? label}已选，${clock}`
            : badge
              ? `${badge}已选`
              : `${label}已选`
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
            onLoadedMetadata={onMeta}
          />
        ) : chipSrc ? (
          <img src={chipSrc} alt="" />
        ) : (
          <span className={styles.attachMeta}>
            <Icon size={14} />
          </span>
        )}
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
          aria-label={`清除${badge ?? label}`}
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
}: MediaAttachSlotProps) {
  const atCap = single
    ? assets.length >= 1
    : typeof max === 'number' && max >= 1 && assets.length >= max
  const showAdd = !atCap
  const addLabel = !single && assets.length > 0 ? '添加' : label

  return (
    <div
      className={cx(styles.attachGroup, alignTop && styles.attachAlignTop)}
      data-slot={label}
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
            label={label}
            icon={Icon}
            badge={badge}
            chipSrc={chipSrc}
            previewSrc={previewSrc}
            video={video}
            onOpen={onOpen}
            onRemove={onRemove}
            onDurationMs={onDurationMs}
          />
        )
      })}
      {showAdd ? (
        <button
          type="button"
          className={styles.attach}
          onClick={onOpen}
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
