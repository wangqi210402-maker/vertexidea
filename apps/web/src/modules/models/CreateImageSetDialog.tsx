import { useId, useState } from 'react'
import type { ImageSetDetail, ImageSetGroup } from '@vertexidea/shared'
import {
  Button,
  Dialog,
  Field,
  Input,
  Select,
  Trash,
  Upload,
  cx,
} from '@vertexidea/ui'
import {
  createImageSet,
  createImageSetGroup,
  registerImageSetScenes,
} from '../../api/resources'
import {
  filesFromDataTransfer,
  filesFromList,
  groupByProductFolder,
  isUploadImage,
  uploadRelativePath,
} from '../../lib/collect-upload-images'
import { useMediaUpload } from '../../shell/media-transfer'
import styles from './models.module.css'

type Props = {
  open: boolean
  token: string
  groups: ImageSetGroup[]
  defaultGroupId?: string
  lockGroup?: boolean
  onOpenChange: (open: boolean) => void
  onCreated?: (set: ImageSetDetail) => void
  onGroupsChanged?: () => void
}

type SceneDraft = {
  localId: string
  file: File
  previewUrl: string
  name: string
}

type FolderDraft = {
  id: string
  name: string
  files: File[]
}

type FormState = {
  name: string
  groupId: string
  scenes: SceneDraft[]
  folders: FolderDraft[]
}

const ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'

function sceneId(): string {
  return `isc_${crypto.randomUUID().replace(/-/g, '')}`
}

function emptyForm(groupId = ''): FormState {
  return { name: '', groupId, scenes: [], folders: [] }
}

/**
 * Create private image sets. UX mirrors product upload:
 * category ≈ brand, set name ≈ SKU, scenes ≈ product assets;
 * folder drag → one set per folder under the selected category.
 */
export function CreateImageSetDialog({
  open,
  token,
  groups,
  defaultGroupId,
  lockGroup = false,
  onOpenChange,
  onCreated,
  onGroupsChanged,
}: Props) {
  const formId = useId()
  const { runUpload } = useMediaUpload()
  const [form, setForm] = useState<FormState>(() => emptyForm())
  const [addingCategory, setAddingCategory] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState('')
  const [categoryBusy, setCategoryBusy] = useState(false)
  const [alertMessage, setAlertMessage] = useState<string | null>(null)
  const [seenOpen, setSeenOpen] = useState(open)

  if (open !== seenOpen) {
    setSeenOpen(open)
    if (open) {
      const initial =
        defaultGroupId && groups.some((g) => g.id === defaultGroupId)
          ? defaultGroupId
          : (groups[0]?.id ?? '')
      setForm((prev) => {
        prev.scenes.forEach((d) => URL.revokeObjectURL(d.previewUrl))
        return emptyForm(initial)
      })
      setAddingCategory(false)
      setNewCategoryName('')
      setCategoryBusy(false)
      setAlertMessage(null)
    } else {
      setForm((prev) => {
        prev.scenes.forEach((d) => URL.revokeObjectURL(d.previewUrl))
        return emptyForm()
      })
    }
  }

  if (
    form.groupId &&
    groups.length > 0 &&
    !groups.some((g) => g.id === form.groupId)
  ) {
    setForm((prev) => ({ ...prev, groupId: groups[0]?.id ?? '' }))
  }
  if (form.groupId && groups.length === 0) {
    setForm((prev) => ({ ...prev, groupId: '' }))
  }

  const lockedGroup = lockGroup
    ? groups.find((g) => g.id === (defaultGroupId || form.groupId))
    : null

  function showAlert(message: string) {
    setAlertMessage(message)
  }

  function addFiles(incoming: File[]) {
    const files = incoming.filter(isUploadImage)
    if (!files.length) {
      showAlert('请选择图片文件')
      return
    }
    const grouped = groupByProductFolder(files, uploadRelativePath)
    if (grouped) {
      setForm((prev) => {
        prev.scenes.forEach((d) => URL.revokeObjectURL(d.previewUrl))
        const folders = prev.folders.map((folder) => ({
          ...folder,
          files: [...folder.files],
        }))
        for (const group of grouped) {
          const existing = folders.find((folder) => folder.name === group.sku)
          if (existing) existing.files.push(...group.items)
          else {
            folders.push({
              id: crypto.randomUUID(),
              name: group.sku,
              files: [...group.items],
            })
          }
        }
        return { ...prev, scenes: [], folders }
      })
      return
    }
    if (form.folders.length > 0) {
      showAlert('请继续选择含套图子文件夹的文件夹，或先移除已识别的套图')
      return
    }
    setForm((prev) => {
      const start = prev.scenes.length
      const next: SceneDraft[] = files.map((file, i) => ({
        localId: crypto.randomUUID(),
        file,
        previewUrl: URL.createObjectURL(file),
        name:
          file.name.replace(/\.[^.]+$/, '') ||
          `场景 ${start + i + 1}`,
      }))
      return { ...prev, scenes: [...prev.scenes, ...next] }
    })
  }

  function removeScene(localId: string) {
    setForm((prev) => {
      const hit = prev.scenes.find((d) => d.localId === localId)
      if (hit) URL.revokeObjectURL(hit.previewUrl)
      return {
        ...prev,
        scenes: prev.scenes.filter((d) => d.localId !== localId),
      }
    })
  }

  function removeFolder(id: string) {
    setForm((prev) => ({
      ...prev,
      folders: prev.folders.filter((folder) => folder.id !== id),
    }))
  }

  function updateFolderName(id: string, name: string) {
    setForm((prev) => ({
      ...prev,
      folders: prev.folders.map((folder) =>
        folder.id === id ? { ...folder, name } : folder,
      ),
    }))
  }

  async function handleCreateCategory() {
    const label = newCategoryName.trim()
    if (!label) {
      showAlert('请填写分类名称')
      return
    }
    if (!token) {
      showAlert('未登录')
      return
    }
    setCategoryBusy(true)
    try {
      const created = await createImageSetGroup(
        token,
        { name: label },
        crypto.randomUUID(),
      )
      setForm((prev) => ({ ...prev, groupId: created.id }))
      setAddingCategory(false)
      setNewCategoryName('')
      onGroupsChanged?.()
    } catch (err) {
      showAlert(err instanceof Error ? err.message : '新建分类失败')
    } finally {
      setCategoryBusy(false)
    }
  }

  async function uploadScenesToSet(
    setId: string,
    label: string,
    files: { file: File; name: string }[],
  ): Promise<ImageSetDetail> {
    const sceneIds = files.map(() => sceneId())
    const uploaded: {
      id: string
      objectKey: string
      thumbObjectKey?: string | null
      name: string
      sortOrder: number
    }[] = Array.from({ length: files.length })

    const { failures } = await runUpload({
      token,
      label,
      files: files.map((f) => f.file),
      kind: 'image',
      imageSetId: setId,
      sceneIds,
      onUploaded: (result) => {
        const draft = files[result.index]!
        uploaded[result.index] = {
          id: sceneIds[result.index]!,
          objectKey: result.objectKey,
          thumbObjectKey: result.thumbObjectKey,
          name: draft.name.trim() || `场景 ${result.index + 1}`,
          sortOrder: result.index,
        }
      },
    })

    const scenes = uploaded.filter(Boolean)
    if (scenes.length === 0) {
      throw new Error(failures[0] || '上传失败')
    }
    if (failures.length > 0 && scenes.length < files.length) {
      throw new Error(failures[0] || '部分场景上传失败')
    }

    return registerImageSetScenes(
      token,
      setId,
      { scenes },
      crypto.randomUUID(),
    )
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.groupId) {
      showAlert('请选择或新建分类')
      return
    }

    const targetGroupId = form.groupId
    const notify = onCreated

    if (form.folders.length > 0) {
      if (form.folders.some((folder) => !folder.name.trim())) {
        showAlert('请填写套图名称')
        return
      }
      const foldersSnapshot = form.folders.map((folder) => ({
        name: folder.name.trim(),
        files: folder.files.map((file, i) => ({
          file,
          name: file.name.replace(/\.[^.]+$/, '') || `场景 ${i + 1}`,
        })),
      }))
      onOpenChange(false)

      void (async () => {
        const errors: string[] = []
        for (const folder of foldersSnapshot) {
          try {
            const created = await createImageSet(
              token,
              { name: folder.name, groupId: targetGroupId },
              crypto.randomUUID(),
            )
            const detail = await uploadScenesToSet(
              created.id,
              folder.name,
              folder.files,
            )
            notify?.(detail)
          } catch (err) {
            errors.push(
              err instanceof Error ? err.message : `${folder.name} 上传失败`,
            )
          }
        }
        onGroupsChanged?.()
        if (errors.length > 0) {
          showAlert(errors[0]!)
        }
      })()
      return
    }

    const setName = form.name.trim()
    if (!setName) {
      showAlert('请填写套图名称')
      return
    }
    if (form.scenes.length === 0) {
      showAlert('请至少上传一张场景图')
      return
    }

    const filesSnapshot = form.scenes.map((d) => ({
      file: d.file,
      name: d.name,
    }))
    form.scenes.forEach((d) => URL.revokeObjectURL(d.previewUrl))
    setForm((prev) => ({ ...prev, scenes: [], folders: [] }))
    onOpenChange(false)

    void (async () => {
      try {
        const created = await createImageSet(
          token,
          { name: setName, groupId: targetGroupId },
          crypto.randomUUID(),
        )
        const detail = await uploadScenesToSet(
          created.id,
          setName,
          filesSnapshot,
        )
        notify?.(detail)
        onGroupsChanged?.()
      } catch (err) {
        showAlert(err instanceof Error ? err.message : '上传失败')
      }
    })()
  }

  const footMeta =
    form.folders.length > 0
      ? `已选 ${form.folders.length} 个套图`
      : form.scenes.length > 0
        ? `已选 ${form.scenes.length} 张`
        : '尚未选择素材'

  return (
    <>
      <Dialog
        open={open}
        title="上传套图"
        onClose={() => onOpenChange(false)}
        size="md"
        footer={
          <>
            <span className={styles.createFootMeta}>{footMeta}</span>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button
              variant="primary"
              leadingIcon={<Upload size={14} />}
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
          onSubmit={handleSubmit}
        >
          <Dropzone
            onAddFiles={addFiles}
            compact={form.scenes.length > 0 || form.folders.length > 0}
          />

          {form.folders.length > 0 ? (
            <ul className={styles.createFolderList}>
              {form.folders.map((folder) => (
                <li key={folder.id} className={styles.createFolderRow}>
                  <label className={styles.createFolderName}>
                    <span>套图名称</span>
                    <Input
                      value={folder.name}
                      onChange={(e) =>
                        updateFolderName(folder.id, e.target.value)
                      }
                    />
                  </label>
                  <span className={styles.createFolderMeta}>
                    {folder.files.length} 张
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    aria-label="移除"
                    onClick={() => removeFolder(folder.id)}
                  >
                    <Trash size={14} />
                  </Button>
                </li>
              ))}
            </ul>
          ) : form.scenes.length > 0 ? (
            <ul className={styles.createThumbStrip}>
              {form.scenes.map((draft) => (
                <li key={draft.localId} className={styles.createThumbItem}>
                  <img src={draft.previewUrl} alt="" />
                  <button
                    type="button"
                    className={styles.createThumbRemove}
                    aria-label={`移除 ${draft.name}`}
                    onClick={() => removeScene(draft.localId)}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          <div className={styles.createUploadMeta}>
            <Field label="分类" htmlFor="iset-group">
              {lockedGroup ? (
                <Input
                  id="iset-group"
                  value={lockedGroup.name}
                  readOnly
                  disabled
                />
              ) : addingCategory ? (
                <div className={styles.createGroupRow}>
                  <Input
                    id="iset-group"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="新分类名称"
                    disabled={categoryBusy}
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        void handleCreateCategory()
                      }
                      if (e.key === 'Escape') {
                        setAddingCategory(false)
                        setNewCategoryName('')
                      }
                    }}
                  />
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={categoryBusy || !newCategoryName.trim()}
                    onClick={() => void handleCreateCategory()}
                  >
                    添加
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={categoryBusy}
                    onClick={() => {
                      setAddingCategory(false)
                      setNewCategoryName('')
                    }}
                  >
                    取消
                  </Button>
                </div>
              ) : (
                <div className={styles.createGroupRow}>
                  <Select
                    id="iset-group"
                    className={styles.createGroupSelect}
                    aria-label="分类"
                    value={form.groupId}
                    disabled={groups.length === 0 || categoryBusy}
                    placement="top"
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        groupId: e.target.value,
                      }))
                    }
                  >
                    <option value="">选择分类</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </Select>
                  <button
                    type="button"
                    className={styles.createManageBtn}
                    disabled={categoryBusy}
                    onClick={() => setAddingCategory(true)}
                  >
                    新建
                  </button>
                </div>
              )}
            </Field>

            {form.folders.length === 0 ? (
              <Field label="套图名称" htmlFor="iset-name">
                <Input
                  id="iset-name"
                  value={form.name}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, name: e.target.value }))
                  }
                  placeholder="SET-001"
                  autoComplete="off"
                  disabled={addingCategory}
                />
              </Field>
            ) : (
              <p className={styles.createBatchHint}>
                批量模式：套图名取自各文件夹名，可在上方列表修改。
              </p>
            )}
          </div>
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
          <p className={styles.createDropTitle}>拖入图片到此处</p>
          <p className={styles.createDropHint}>
            单套多图，或文件夹结构「分类 / 套图名 / 图片」批量上传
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
