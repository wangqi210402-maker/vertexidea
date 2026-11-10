import type { ComponentType, SVGProps } from 'react'
import { Plus, X, cx } from '@vertexidea/ui'
import { mediaThumbUrl, type MediaRef } from './media-ref'
import styles from './media-attach.module.css'

type IconType = ComponentType<SVGProps<SVGSVGElement> & { size?: number }>

export type MediaAttachSlotProps = {
  label: string
  icon: IconType
  assets: MediaRef[]
  onOpen: () => void
  onRemove: (id: string) => void
  /** When true, only one asset — add button hidden once filled. */
  single?: boolean
  video?: boolean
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

export function MediaAttachSlot({
  label,
  icon: Icon,
  assets,
  onOpen,
  onRemove,
  single = false,
  video = false,
  max,
  indexOffset,
}: MediaAttachSlotProps) {
  const atCap = single
    ? assets.length >= 1
    : typeof max === 'number' && max >= 1 && assets.length >= max
  const showAdd = !atCap
  const addLabel = !single && assets.length > 0 ? '添加' : label

  return (
    <div className={styles.attachGroup} data-slot={label}>
      {assets.map((asset, i) => {
        const badge =
          typeof indexOffset === 'number'
            ? `图${indexOffset + i}`
            : null
        const chipSrc = mediaThumbUrl(asset)
        const previewSrc = (asset.url || chipSrc).trim()
        return (
          <div key={asset.id} className={styles.attachItem}>
            <button
              type="button"
              className={cx(styles.attach, styles.attachHas)}
              onClick={onOpen}
              aria-label={badge ? `${badge}已选` : `${label}已选`}
            >
              {chipSrc ? (
                video ? (
                  <video
                    src={asset.url}
                    muted
                    playsInline
                    preload="metadata"
                  />
                ) : (
                  <img src={chipSrc} alt="" />
                )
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
                    src={previewSrc}
                    muted
                    playsInline
                    preload="metadata"
                  />
                ) : (
                  <img src={previewSrc} alt="" />
                )}
              </div>
            ) : null}
          </div>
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
