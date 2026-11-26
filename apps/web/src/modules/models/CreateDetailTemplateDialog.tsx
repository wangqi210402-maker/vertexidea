import { useId, useRef, useState } from 'react'
import {
  DETAIL_TEMPLATE_IMAGE_CAP,
  type DetailTemplateCategory,
  type DetailTemplateDetail,
} from '@vertexidea/shared'
import {
  Button,
  Dialog,
  Field,
  Input,
  Select,
  Upload,
  cx,
} from '@vertexidea/ui'
import {
  filesFromDataTransfer,
  filesFromList,
  isUploadImage,
} from '../../lib/collect-upload-images'
import { createDetailTemplateFromFiles } from './createDetailTemplate'
import styles from './models.module.css'

type Props = {
  open: boolean
  token: string
  categories: DetailTemplateCategory[]
  defaultCategoryId?: string
  onOpenChange: (open: boolean) => void
  onCreated?: (tpl: DetailTemplateDetail) => void
  onFailed?: (message: string) => void
}

type ImageDraft = {
  localId: string
  file: File
  previewUrl: string
}

const ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'

function revokeAll(drafts: ImageDraft[]) {
  for (const draft of drafts) URL.revokeObjectURL(draft.previewUrl)
}

export function CreateDetailTemplateDialog({
  open,
  token,
  categories,
  defaultCategoryId = '',
  onOpenChange,
  onCreated,
  onFailed,
}: Props) {
  const formId = useId()
  const submitLock = useRef(false)
  const [name, setName] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [images, setImages] = useState<ImageDraft[]>([])
  const [error, setError] = useState<string | null>(null)
  const [seenOpen, setSeenOpen] = useState(open)

  if (open !== seenOpen) {
    setSeenOpen(open)
    if (open) {
      submitLock.current = false
      setName('')
      setCategoryId(
        defaultCategoryId &&
          categories.some((entry) => entry.id === defaultCategoryId)
          ? defaultCategoryId
          : '',
      )
      setImages((prev) => {
        revokeAll(prev)
        return []
      })
      setError(null)
    } else {
      setImages((prev) => {
        revokeAll(prev)
        return []
      })
    }
  }

  function addFiles(incoming: File[]) {
    const files = incoming.filter(isUploadImage)
    if (!files.length) {
      setError('请选择图片文件（JPG / PNG / WebP）')
      return
    }
    setImages((prev) => {
      const room = DETAIL_TEMPLATE_IMAGE_CAP - prev.length
      if (room <= 0) {
        setError(`详情图最多 ${DETAIL_TEMPLATE_IMAGE_CAP} 张`)
        return prev
      }
      const next = files.slice(0, room).map((file) => ({
        localId: crypto.randomUUID(),
        file,
        previewUrl: URL.createObjectURL(file),
      }))
      if (files.length > room) {
        setError(`详情图最多 ${DETAIL_TEMPLATE_IMAGE_CAP} 张，已截取前 ${room} 张`)
      } else {
        setError(null)
      }
      return [...prev, ...next]
    })
  }

  function removeImage(localId: string) {
    setImages((prev) => {
      const hit = prev.find((draft) => draft.localId === localId)
      if (hit) URL.revokeObjectURL(hit.previewUrl)
      return prev.filter((draft) => draft.localId !== localId)
    })
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (submitLock.current) return
    const title = name.trim()
    if (!title) {
      setError('请填写模板名称')
      return
    }
    if (!images.length) {
      setError('请至少上传一张详情图')
      return
    }
    if (!token) {
      setError('未登录')
      return
    }

    const files = images.map((draft) => draft.file)
    const chosenCategory = categoryId || null
    const notify = onCreated
    const fail = onFailed
    setError(null)
    submitLock.current = true
    revokeAll(images)
    setImages([])
    onOpenChange(false)

    try {
      const created = await createDetailTemplateFromFiles({
        token,
        name: title,
        categoryId: chosenCategory,
        files,
      })
      notify?.(created)
    } catch (err) {
      fail?.(err instanceof Error ? err.message : '上传详情图模板失败')
    }
  }

  const canSubmit = Boolean(name.trim()) && images.length > 0

  return (
    <Dialog
      open={open}
      title="上传详情图模板"
      description="上传一组详情图，可选用分类；模板会出现在「详情图」列表中"
      onClose={() => onOpenChange(false)}
      size="md"
      footer={
        <>
          <span className={styles.createFootMeta}>
            {images.length > 0
              ? `已选 ${images.length} 张`
              : '请上传详情图'}
          </span>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            variant="primary"
            leadingIcon={<Upload size={14} />}
            disabled={!canSubmit}
            onClick={() => {
              const formEl = document.getElementById(
                formId,
              ) as HTMLFormElement | null
              formEl?.requestSubmit()
            }}
          >
            确认上传
          </Button>
        </>
      }
    >
      <form
        id={formId}
        className={styles.createForm}
        onSubmit={(e) => void handleSubmit(e)}
      >
        <Dropzone
          onAddFiles={addFiles}
          compact={images.length > 0}
        />

        {images.length > 0 ? (
          <ul className={styles.createThumbStrip}>
            {images.map((draft) => (
              <li key={draft.localId} className={styles.createThumbItem}>
                <img src={draft.previewUrl} alt="" />
                <button
                  type="button"
                  className={styles.createThumbRemove}
                  aria-label={`移除 ${draft.file.name}`}
                  onClick={() => removeImage(draft.localId)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        <Field label="模板名称" htmlFor="dtpl-name">
          <Input
            id="dtpl-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="例如：短靴详情页"
            maxLength={80}
            autoFocus
          />
        </Field>

        <Field label="分类（可选）" htmlFor="dtpl-category">
          <Select
            id="dtpl-category"
            className={styles.createGroupSelect}
            aria-label="详情图分类"
            value={categoryId}
            placement="bottom"
            onChange={(e) => setCategoryId(e.target.value)}
          >
            <option value="">未分类</option>
            {categories.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </Select>
        </Field>

        {error ? <p className={styles.errorText}>{error}</p> : null}
      </form>
    </Dialog>
  )
}

function Dropzone({
  onAddFiles,
  compact = false,
}: {
  onAddFiles: (files: File[]) => void
  compact?: boolean
}) {
  const [dragging, setDragging] = useState(false)

  return (
    <div
      className={cx(
        styles.createDrop,
        compact && styles.createDropCompact,
        dragging && styles.createDropOn,
      )}
      onDragEnter={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragOver={(e) => {
        e.preventDefault()
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        void filesFromDataTransfer(e.dataTransfer).then(onAddFiles)
      }}
    >
      {compact ? (
        <p className={styles.createDropHint}>继续拖入，或追加文件 / 文件夹</p>
      ) : (
        <>
          <p className={styles.createDropTitle}>拖入详情图到此处</p>
          <p className={styles.createDropHint}>
            支持 JPG / PNG / WebP，最多 {DETAIL_TEMPLATE_IMAGE_CAP} 张
          </p>
        </>
      )}
      <div className={styles.createDropActions}>
        <label className={styles.createFileBtn}>
          选择文件
          <input
            type="file"
            accept={ACCEPT}
            multiple
            hidden
            onChange={(e) => {
              onAddFiles(filesFromList(e.target.files))
              e.target.value = ''
            }}
          />
        </label>
        <label
          className={cx(styles.createFileBtn, styles.createFileBtnPrimary)}
        >
          选择文件夹
          <input
            type="file"
            accept={ACCEPT}
            multiple
            // @ts-expect-error webkitdirectory is non-standard but supported
            webkitdirectory=""
            directory=""
            hidden
            onChange={(e) => {
              onAddFiles(filesFromList(e.target.files))
              e.target.value = ''
            }}
          />
        </label>
      </div>
    </div>
  )
}
