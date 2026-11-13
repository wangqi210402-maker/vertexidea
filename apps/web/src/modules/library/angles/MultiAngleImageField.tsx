import { Trash, Upload, cx } from '@vertexidea/ui'
import styles from '../library.module.css'
import type { AngleImageDraft } from './types'

const ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'

type Props = {
  images: AngleImageDraft[]
  canAdd: boolean
  max: number
  disabled?: boolean
  onAddFiles: (files: FileList | File[]) => void
  onReplaceAt: (index: number, file: File | null) => void
  onRemoveAt: (index: number) => void
}

export function MultiAngleImageField({
  images,
  canAdd,
  max,
  disabled = false,
  onAddFiles,
  onReplaceAt,
  onRemoveAt,
}: Props) {
  return (
    <div className={styles.extraBlock}>
      <div className={styles.extraHead}>
        <span>
          多角度参考图<em className={styles.req}>*</em>
          <span className={styles.angleHint}>（1–{max} 张）</span>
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
          className={cx(styles.slotDrop, styles.angleEmptyDrop)}
        >
          <span className={styles.slotHint}>
            <Upload size={16} />
            选择图片，可多选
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
        <div className={styles.angleGrid}>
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
