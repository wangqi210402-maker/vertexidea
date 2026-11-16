import { useState, type DragEvent } from 'react'
import { Trash, Upload, cx } from '@vertexidea/ui'
import { filesFromDataTransfer } from '../../lib/collect-upload-images'
import styles from './library.module.css'
import type { AngleImageDraft } from './angles'

const ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'

type Props = {
  image: AngleImageDraft | null
  disabled?: boolean
  onAddFiles: (files: FileList | File[]) => void
  onReplace: (file: File | null) => void
  onClear: () => void
}

/** Single portrait stage for model upload — empty drop or full-bleed preview. */
export function ModelPortraitStage({
  image,
  disabled = false,
  onAddFiles,
  onReplace,
  onClear,
}: Props) {
  const [dragging, setDragging] = useState(false)
  const preview = image?.previewUrl || image?.existingUrl || null

  function acceptDropped(e: DragEvent) {
    e.preventDefault()
    e.stopPropagation()
    setDragging(false)
    if (disabled) return
    void filesFromDataTransfer(e.dataTransfer).then((files) => {
      if (files.length === 0) return
      if (preview) onReplace(files[0] ?? null)
      else onAddFiles(files)
    })
  }

  return (
    <div
      className={cx(
        styles.portraitStage,
        dragging && styles.portraitStageDragging,
        preview && styles.portraitStageFilled,
      )}
      role="group"
      aria-label="模特参考图"
      onDragEnter={(e) => {
        e.preventDefault()
        if (!disabled) setDragging(true)
      }}
      onDragOver={(e) => {
        e.preventDefault()
        if (!disabled) e.dataTransfer.dropEffect = 'copy'
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return
        setDragging(false)
      }}
      onDrop={acceptDropped}
    >
      <div className={styles.portraitStageHead}>
        <span className={styles.portraitStageLabel}>
          模特参考图<em className={styles.req}>*</em>
        </span>
        {preview ? (
          <button
            type="button"
            className={styles.portraitClear}
            disabled={disabled}
            aria-label="移除参考图"
            onClick={onClear}
          >
            <Trash size={14} />
            移除
          </button>
        ) : null}
      </div>

      {preview ? (
        <label className={styles.portraitPreview}>
          <img src={preview} alt="" className={styles.portraitImg} />
          <span className={styles.portraitReplace}>
            <Upload size={14} />
            更换图片
          </span>
          <input
            type="file"
            accept={ACCEPT}
            hidden
            disabled={disabled}
            onChange={(e) => {
              onReplace(e.target.files?.[0] ?? null)
              e.target.value = ''
            }}
          />
        </label>
      ) : (
        <label
          className={cx(
            styles.portraitDrop,
            dragging && styles.portraitDropActive,
          )}
        >
          <span className={styles.portraitDropIcon} aria-hidden>
            <Upload size={22} />
          </span>
          <span className={styles.portraitDropTitle}>
            点击上传，或拖拽到此处
          </span>
          <span className={styles.portraitDropHint}>
            也可直接粘贴 · JPG / PNG / WebP · 1 张
          </span>
          <input
            type="file"
            accept={ACCEPT}
            hidden
            disabled={disabled}
            onChange={(e) => {
              if (e.target.files?.length) onAddFiles(e.target.files)
              e.target.value = ''
            }}
          />
        </label>
      )}
    </div>
  )
}
