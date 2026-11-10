import { useId, useState } from 'react'
import type { ImageSetDetail, ImageSetGroup } from '@vertexidea/shared'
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
  createImageSet,
  registerImageSetScenes,
} from '../../api/resources'
import { uploadImageWithPreview } from '../../lib/upload-with-preview'
import {
  filesFromDataTransfer,
  filesFromList,
  isUploadImage,
} from '../../lib/collect-upload-images'
import styles from './models.module.css'

type Props = {
  open: boolean
  token: string
  groups: ImageSetGroup[]
  /** Prefill / lock when opened from inside a category. */
  defaultGroupId?: string
  lockGroup?: boolean
  onOpenChange: (open: boolean) => void
  onCreated?: (set: ImageSetDetail) => void
}

type Draft = {
  localId: string
  file: File
  previewUrl: string
  name: string
}

const ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'

function sceneId(): string {
  return `isc_${crypto.randomUUID().replace(/-/g, '')}`
}

export function CreateImageSetDialog({
  open,
  token,
  groups,
  defaultGroupId,
  lockGroup = false,
  onOpenChange,
  onCreated,
}: Props) {
  const formId = useId()
  const [name, setName] = useState('')
  const [groupId, setGroupId] = useState('')
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [pending, setPending] = useState(false)
  const [alertMessage, setAlertMessage] = useState<string | null>(null)
  const [seenOpen, setSeenOpen] = useState(open)

  if (open !== seenOpen) {
    setSeenOpen(open)
    if (open) {
      const initial =
        defaultGroupId && groups.some((g) => g.id === defaultGroupId)
          ? defaultGroupId
          : (groups[0]?.id ?? '')
      setName('')
      setGroupId(initial)
      setDrafts((prev) => {
        prev.forEach((d) => URL.revokeObjectURL(d.previewUrl))
        return []
      })
      setPending(false)
      setAlertMessage(null)
    } else {
      setDrafts((prev) => {
        prev.forEach((d) => URL.revokeObjectURL(d.previewUrl))
        return []
      })
    }
  }

  const lockedGroup = lockGroup
    ? groups.find((g) => g.id === (defaultGroupId || groupId))
    : null

  function addFiles(incoming: File[]) {
    const files = incoming.filter(isUploadImage)
    if (!files.length) {
      setAlertMessage('请选择图片文件')
      return
    }
    setDrafts((prev) => [
      ...prev,
      ...files.map((file, i) => ({
        localId: crypto.randomUUID(),
        file,
        previewUrl: URL.createObjectURL(file),
        name: file.name.replace(/\.[^.]+$/, '') || `场景 ${prev.length + i + 1}`,
      })),
    ])
  }

  function removeDraft(localId: string) {
    setDrafts((prev) => {
      const hit = prev.find((d) => d.localId === localId)
      if (hit) URL.revokeObjectURL(hit.previewUrl)
      return prev.filter((d) => d.localId !== localId)
    })
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) {
      setAlertMessage('请填写套图名称')
      return
    }
    if (!groupId) {
      setAlertMessage('请选择分类')
      return
    }
    if (drafts.length === 0) {
      setAlertMessage('请至少添加一张场景图')
      return
    }
    setPending(true)
    try {
      const created = await createImageSet(
        token,
        { name: name.trim(), groupId },
        crypto.randomUUID(),
      )

      const uploaded: {
        id: string
        objectKey: string
        thumbObjectKey?: string | null
        name: string
        sortOrder: number
      }[] = []

      await Promise.all(
        drafts.map(async (draft, index) => {
          const id = sceneId()
          const { objectKey, thumbObjectKey } = await uploadImageWithPreview(
            token,
            draft.file,
            'image',
            { imageSetId: created.id, sceneId: id },
          )
          uploaded.push({
            id,
            objectKey,
            thumbObjectKey,
            name: draft.name.trim() || `场景 ${index + 1}`,
            sortOrder: index,
          })
        }),
      )

      uploaded.sort((a, b) => a.sortOrder - b.sortOrder)
      const detail = await registerImageSetScenes(
        token,
        created.id,
        { scenes: uploaded },
        crypto.randomUUID(),
      )
      drafts.forEach((d) => URL.revokeObjectURL(d.previewUrl))
      setDrafts([])
      onOpenChange(false)
      onCreated?.(detail)
    } catch (err) {
      setAlertMessage(err instanceof Error ? err.message : '创建套图失败')
    } finally {
      setPending(false)
    }
  }

  const canSubmit =
    !pending && Boolean(name.trim()) && Boolean(groupId) && drafts.length > 0

  return (
    <>
      <Dialog
        open={open}
        title="新建套图"
        description="上传场景图，归入分类后建成项目私有套图"
        onClose={() => !pending && onOpenChange(false)}
        size="md"
        footer={
          <>
            <span className={styles.createFootMeta}>
              {drafts.length > 0 ? `已选 ${drafts.length} 张` : '尚未选择图片'}
            </span>
            <Button
              variant="ghost"
              disabled={pending}
              onClick={() => onOpenChange(false)}
            >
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
              {pending ? '创建中…' : '确认创建'}
            </Button>
          </>
        }
      >
        <form
          id={formId}
          className={styles.createForm}
          onSubmit={(e) => void handleSubmit(e)}
        >
          <Field label="名称" htmlFor="iset-name">
            <Input
              id="iset-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：白底静物"
              autoFocus
              disabled={pending}
            />
          </Field>

          <Field label="分类" htmlFor="iset-group">
            {lockedGroup ? (
              <Input
                id="iset-group"
                value={lockedGroup.name}
                readOnly
                disabled
              />
            ) : (
              <Select
                id="iset-group"
                className={styles.createGroupSelect}
                aria-label="套图分类"
                value={groupId}
                disabled={pending || groups.length === 0}
                placement="bottom"
                onChange={(e) => setGroupId(e.target.value)}
              >
                <option value="">选择分类</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>

          {groups.length === 0 && !lockedGroup ? (
            <p className={styles.createHint}>请先新建分类，再创建套图</p>
          ) : null}

          <Dropzone
            onAddFiles={addFiles}
            compact={drafts.length > 0}
            disabled={pending}
          />

          {drafts.length > 0 ? (
            <ul className={styles.createThumbStrip}>
              {drafts.map((draft) => (
                <li key={draft.localId} className={styles.createThumbItem}>
                  <img src={draft.previewUrl} alt="" />
                  <button
                    type="button"
                    className={styles.createThumbRemove}
                    aria-label={`移除 ${draft.name}`}
                    disabled={pending}
                    onClick={() => removeDraft(draft.localId)}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </form>
      </Dialog>

      {alertMessage ? (
        <div className={styles.createAlertRoot} role="alertdialog">
          <div className={styles.createAlertCard}>
            <p>{alertMessage}</p>
            <Button variant="primary" onClick={() => setAlertMessage(null)}>
              知道了
            </Button>
          </div>
        </div>
      ) : null}
    </>
  )
}

function Dropzone({
  onAddFiles,
  compact = false,
  disabled = false,
}: {
  onAddFiles: (files: File[]) => void
  compact?: boolean
  disabled?: boolean
}) {
  const [dragging, setDragging] = useState(false)

  return (
    <div
      className={cx(
        styles.createDrop,
        compact && styles.createDropCompact,
        dragging && styles.createDropOn,
        disabled && styles.createDropDisabled,
      )}
      onDragEnter={(e) => {
        if (disabled) return
        e.preventDefault()
        setDragging(true)
      }}
      onDragOver={(e) => {
        if (disabled) return
        e.preventDefault()
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        if (disabled) return
        e.preventDefault()
        setDragging(false)
        void filesFromDataTransfer(e.dataTransfer).then(onAddFiles)
      }}
    >
      {compact ? (
        <p className={styles.createDropHint}>继续拖入，或追加文件</p>
      ) : (
        <>
          <Upload size={22} className={styles.createDropIcon} aria-hidden />
          <p className={styles.createDropTitle}>拖入场景图到此处</p>
          <p className={styles.createDropHint}>支持 JPG / PNG / WebP，可一次多选</p>
        </>
      )}
      <label className={styles.createFileBtn}>
        选择文件
        <input
          type="file"
          accept={ACCEPT}
          multiple
          hidden
          disabled={disabled}
          onChange={(e) => {
            onAddFiles(filesFromList(e.target.files))
            e.target.value = ''
          }}
        />
      </label>
    </div>
  )
}
