import { useState, type DragEvent } from 'react'
import { Trash, Upload, cx } from '@vertexidea/ui'
import { filesFromDataTransfer } from '../../../lib/collect-upload-images'
import styles from '../library.module.css'
import type { AngleImageDraft } from './types'

const ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'

type Props = {
  images: AngleImageDraft[]
  canAdd: boolean
  max: number
  disabled?: boolean
  /** Left-column drop used by the library upload dialog. */
  stage?: boolean
  label?: string
  onAddFiles: (files: FileList | File[]) => void
  onReplaceAt: (index: number, file: File | null) => void
  onRemoveAt: (index: number) => void
}

export function MultiAngleImageField({
  images,
  canAdd,
  max,
  disabled = false,
  stage = false,
  label,
  onAddFiles,
  onReplaceAt,
  onRemoveAt,
}: Props) {
  const [dragging, setDragging] = useState(false)

  function acceptDropped(e: DragEvent) {
    e.preventDefault()
    e.stopPropagation()
    setDragging(false)
    if (disabled || !canAdd) return
    void filesFromDataTransfer(e.dataTransfer).then((files) => {
      if (files.length > 0) onAddFiles(files)
    })
  }

  const fieldLabel = label ?? (max <= 1 ? '模特参考图' : '多角度参考图')
  const countHint = max <= 1 ? '1 张' : `1–${max} 张`

  if (stage && images.length === 0) {
    return (
      <div
        className={cx(
          styles.portraitStage,
          dragging && styles.portraitStageDragging,
        )}
        role="group"
        aria-label={fieldLabel}
        onDragEnter={(e) => {
          e.preventDefault()
          if (!disabled && canAdd) setDragging(true)
        }}
        onDragOver={(e) => {
          e.preventDefault()
          if (!disabled && canAdd) e.dataTransfer.dropEffect = 'copy'
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node)) return
          setDragging(false)
        }}
        onDrop={acceptDropped}
      >
        <div className={styles.portraitStageHead}>
          <span className={styles.portraitStageLabel}>
            {fieldLabel}
            <em className={styles.req}>*</em>
          </span>
        </div>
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
            也可直接粘贴 · JPG / PNG / WebP · {countHint}
          </span>
          <input
            type="file"
            accept={ACCEPT}
            multiple={max > 1}
            hidden
            disabled={disabled}
            onChange={(e) => {
              if (e.target.files?.length) onAddFiles(e.target.files)
              e.target.value = ''
            }}
          />
        </label>
      </div>
    )
  }

  if (stage) {
    return (
      <div
        className={cx(
          styles.portraitStage,
          dragging && styles.portraitStageDragging,
        )}
        role="group"
        aria-label={fieldLabel}
        onDragEnter={(e) => {
          e.preventDefault()
          if (!disabled && canAdd) setDragging(true)
        }}
        onDragOver={(e) => {
          e.preventDefault()
          if (!disabled && canAdd) e.dataTransfer.dropEffect = 'copy'
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node)) return
          setDragging(false)
        }}
        onDrop={acceptDropped}
      >
        <div className={styles.portraitStageHead}>
          <span className={styles.portraitStageLabel}>
            {fieldLabel}
            <em className={styles.req}>*</em>
            <span className={styles.angleHint}>（{countHint}）</span>
          </span>
          {canAdd ? (
            <label className={styles.extraAdd}>
              <Upload size={14} />
              添加
              <input
                type="file"
                accept={ACCEPT}
                multiple
                hidden
                disabled={disabled}
                onChange={(e) => {
                  if (e.target.files?.length) onAddFiles(e.target.files)
                  e.target.value = ''
                }}
              />
            </label>
          ) : null}
        </div>
        <div className={styles.portraitStack}>
          {images.map((draft, index) => {
            const preview = draft.previewUrl || draft.existingUrl
            return (
              <div key={draft.localId} className={styles.portraitStackItem}>
                <label className={styles.portraitPreview}>
                  {preview ? (
                    <img src={preview} alt="" className={styles.portraitImg} />
                  ) : null}
                  <span className={styles.portraitReplace}>
                    <Upload size={14} />
                    更换
                  </span>
                  <input
                    type="file"
                    accept={ACCEPT}
                    hidden
                    disabled={disabled}
                    onChange={(e) => {
                      onReplaceAt(index, e.target.files?.[0] ?? null)
                      e.target.value = ''
                    }}
                  />
                </label>
                <button
                  type="button"
                  className={styles.portraitClear}
                  disabled={disabled}
                  aria-label={`移除图 ${index + 1}`}
                  onClick={() => onRemoveAt(index)}
                >
                  <Trash size={14} />
                  移除
                </button>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div
      className={cx(styles.extraBlock, styles.angleField)}
      role="group"
      aria-label={fieldLabel}
      onDragEnter={(e) => {
        e.preventDefault()
        if (!disabled && canAdd) setDragging(true)
      }}
      onDragOver={(e) => {
        e.preventDefault()
        if (!disabled && canAdd) e.dataTransfer.dropEffect = 'copy'
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return
        setDragging(false)
      }}
      onDrop={acceptDropped}
    >
      <div className={styles.extraHead}>
        <span>
          {fieldLabel}
          <em className={styles.req}>*</em>
          <span className={styles.angleHint}>（{countHint}）</span>
        </span>
        {canAdd ? (
          <label className={styles.extraAdd}>
            <Upload size={14} />
            添加
            <input
              type="file"
              accept={ACCEPT}
              multiple
              hidden
              disabled={disabled}
              onChange={(e) => {
                if (e.target.files?.length) onAddFiles(e.target.files)
                e.target.value = ''
              }}
            />
          </label>
        ) : null}
      </div>

      {images.length === 0 ? (
        <label
          className={cx(
            styles.slotDrop,
            styles.angleEmptyDrop,
            dragging && styles.angleDropDragging,
          )}
        >
          <span className={styles.slotHint}>
            <Upload size={16} />
            点击、拖拽或粘贴图片
          </span>
          <input
            type="file"
            accept={ACCEPT}
            multiple
            hidden
            disabled={disabled}
            onChange={(e) => {
              if (e.target.files?.length) onAddFiles(e.target.files)
              e.target.value = ''
            }}
          />
        </label>
      ) : (
        <div
          className={cx(
            styles.angleGrid,
            dragging && styles.angleDropDragging,
          )}
        >
          {images.map((draft, index) => {
            const preview = draft.previewUrl || draft.existingUrl
            return (
              <div key={draft.localId} className={styles.slotCard}>
                <div className={styles.slotHead}>
                  <span>图 {index + 1}</span>
                  <button
                    type="button"
                    className={styles.slotClear}
                    disabled={disabled}
                    aria-label={`移除图 ${index + 1}`}
                    onClick={() => onRemoveAt(index)}
                  >
                    <Trash size={14} />
                  </button>
                </div>
                <label
                  className={cx(
                    styles.slotDrop,
                    preview && styles.slotDropFilled,
                  )}
                >
                  {preview ? (
                    <img
                      src={preview}
                      alt=""
                      className={styles.slotPreview}
                    />
                  ) : (
                    <span className={styles.slotHint}>
                      <Upload size={16} />
                      选择
                    </span>
                  )}
                  <input
                    type="file"
                    accept={ACCEPT}
                    hidden
                    disabled={disabled}
                    onChange={(e) => {
                      const file = e.target.files?.[0] ?? null
                      onReplaceAt(index, file)
                      e.target.value = ''
                    }}
                  />
                </label>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
