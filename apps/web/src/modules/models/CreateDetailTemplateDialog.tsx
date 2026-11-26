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
  Trash,
  Upload,
  cx,
} from '@vertexidea/ui'
import {
  createDetailTemplateCategory,
  fetchDetailTemplateCategories,
} from '../../api/resources'
import {
  filesFromDataTransfer,
  filesFromList,
  filesFromZipArchive,
  groupDetailTemplateFolders,
  isUploadImage,
  isZipArchiveFile,
  uploadRelativePath,
} from '../../lib/collect-upload-images'
import { createDetailTemplateFromFiles } from './createDetailTemplate'
import { DetailTemplateCategoryDialog } from './DetailTemplateCategoryDialog'
import styles from './models.module.css'

type Props = {
  open: boolean
  token: string
  categories: DetailTemplateCategory[]
  defaultCategoryId?: string
  onOpenChange: (open: boolean) => void
  onCreated?: (tpl: DetailTemplateDetail) => void
  onFailed?: (message: string) => void
  /** After create/rename/delete category — refresh parent catalog chips. */
  onCategoriesChanged?: () => void
}

type FolderDraft = {
  id: string
  name: string
  files: File[]
}

const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'
const ZIP_ACCEPT = '.zip,application/zip,application/x-zip-compressed'

function emptyFolders(): FolderDraft[] {
  return []
}

export function CreateDetailTemplateDialog({
  open,
  token,
  categories,
  defaultCategoryId = '',
  onOpenChange,
  onCreated,
  onFailed,
  onCategoriesChanged,
}: Props) {
  const formId = useId()
  const submitLock = useRef(false)
  const [categoryId, setCategoryId] = useState('')
  const [localCategories, setLocalCategories] =
    useState<DetailTemplateCategory[]>(categories)
  const [addingCategory, setAddingCategory] = useState(false)
  const [newCategoryName, setNewCategoryName] = useState('')
  const [categoryBusy, setCategoryBusy] = useState(false)
  const [manageOpen, setManageOpen] = useState(false)
  const [folders, setFolders] = useState<FolderDraft[]>(emptyFolders)
  const [error, setError] = useState<string | null>(null)
  const [seenOpen, setSeenOpen] = useState(open)

  if (open !== seenOpen) {
    setSeenOpen(open)
    if (open) {
      submitLock.current = false
      setLocalCategories(categories)
      setCategoryId(
        defaultCategoryId &&
          categories.some((entry) => entry.id === defaultCategoryId)
          ? defaultCategoryId
          : '',
      )
      setAddingCategory(false)
      setNewCategoryName('')
      setCategoryBusy(false)
      setManageOpen(false)
      setFolders(emptyFolders())
      setError(null)
    } else {
      setFolders(emptyFolders())
      setAddingCategory(false)
      setNewCategoryName('')
      setManageOpen(false)
    }
  }

  if (
    !addingCategory &&
    categoryId &&
    localCategories.length > 0 &&
    !localCategories.some((entry) => entry.id === categoryId)
  ) {
    setCategoryId('')
  }

  async function handleCreateCategory() {
    const label = newCategoryName.trim()
    if (!label) {
      setError('请填写分类名称')
      return
    }
    if (!token) {
      setError('未登录')
      return
    }
    setCategoryBusy(true)
    setError(null)
    try {
      const created = await createDetailTemplateCategory(
        token,
        label,
        crypto.randomUUID(),
      )
      setLocalCategories((prev) => {
        if (prev.some((entry) => entry.id === created.id)) return prev
        return [...prev, created]
      })
      setCategoryId(created.id)
      setAddingCategory(false)
      setNewCategoryName('')
      onCategoriesChanged?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : '新建分类失败')
    } finally {
      setCategoryBusy(false)
    }
  }

  async function reloadCategories() {
    if (!token) return
    const catalog = await fetchDetailTemplateCategories(token)
    setLocalCategories(catalog.categories)
    if (
      categoryId &&
      !catalog.categories.some((entry) => entry.id === categoryId)
    ) {
      setCategoryId('')
    }
    onCategoriesChanged?.()
  }

  function mergeFolderGroups(
    groups: { sku: string; items: File[] }[],
  ): void {
    setFolders((prev) => {
      const next = prev.map((folder) => ({
        ...folder,
        files: [...folder.files],
      }))
      for (const group of groups) {
        const images = group.items.filter(isUploadImage)
        if (!images.length) continue
        const existing = next.find((folder) => folder.name === group.sku)
        if (existing) {
          const room = DETAIL_TEMPLATE_IMAGE_CAP - existing.files.length
          if (room > 0) existing.files.push(...images.slice(0, room))
        } else {
          next.push({
            id: crypto.randomUUID(),
            name: group.sku,
            files: images.slice(0, DETAIL_TEMPLATE_IMAGE_CAP),
          })
        }
      }
      return next
    })
    setError(null)
  }

  async function addIncoming(incoming: File[]) {
    if (!incoming.length) {
      setError('请拖入模板文件夹，或上传 ZIP')
      return
    }

    const zips = incoming.filter(isZipArchiveFile)
    const rest = incoming.filter((file) => !isZipArchiveFile(file))
    const expanded: File[] = [...rest.filter(isUploadImage)]

    for (const zip of zips) {
      try {
        const fromZip = await filesFromZipArchive(zip)
        expanded.push(...fromZip)
      } catch {
        setError(`无法读取压缩包「${zip.name}」`)
        return
      }
    }

    if (!expanded.length) {
      setError('压缩包或文件夹里没有可用的详情图（JPG / PNG / WebP）')
      return
    }

    const grouped = groupDetailTemplateFolders(expanded, uploadRelativePath)
    if (!grouped?.length) {
      setError(
        '请按文件夹上传：每个文件夹是一个模板，文件夹名即模板名；也可上传含多个模板文件夹的 ZIP',
      )
      return
    }
    mergeFolderGroups(grouped)
  }

  function removeFolder(id: string) {
    setFolders((prev) => prev.filter((folder) => folder.id !== id))
  }

  function updateFolderName(id: string, name: string) {
    setFolders((prev) =>
      prev.map((folder) =>
        folder.id === id ? { ...folder, name } : folder,
      ),
    )
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (submitLock.current) return
    if (!folders.length) {
      setError('请先添加模板文件夹或 ZIP')
      return
    }
    if (folders.some((folder) => !folder.name.trim())) {
      setError('请填写每个模板的名称')
      return
    }
    if (folders.some((folder) => folder.files.length === 0)) {
      setError('每个模板至少需要一张详情图')
      return
    }
    if (!token) {
      setError('未登录')
      return
    }

    const snapshot = folders.map((folder) => ({
      name: folder.name.trim(),
      files: [...folder.files],
    }))
    const chosenCategory = categoryId || null
    const notify = onCreated
    const fail = onFailed
    setError(null)
    submitLock.current = true
    setFolders(emptyFolders())
    onOpenChange(false)

    void (async () => {
      const errors: string[] = []
      for (const folder of snapshot) {
        try {
          const created = await createDetailTemplateFromFiles({
            token,
            name: folder.name,
            categoryId: chosenCategory,
            files: folder.files,
          })
          notify?.(created)
        } catch (err) {
          errors.push(
            err instanceof Error
              ? err.message
              : `「${folder.name}」上传失败`,
          )
        }
      }
      if (errors.length > 0) {
        fail?.(errors[0]!)
      }
    })()
  }

  const totalImages = folders.reduce(
    (sum, folder) => sum + folder.files.length,
    0,
  )
  const canSubmit =
    folders.length > 0 &&
    folders.every((folder) => folder.name.trim() && folder.files.length > 0)

  return (
    <Dialog
      open={open}
      title="上传详情图模板"
      description="一个文件夹是一个模板，文件夹名即模板名；可一次拖入多个文件夹，或上传 ZIP"
      onClose={() => onOpenChange(false)}
      size="md"
      footer={
        <>
          <span className={styles.createFootMeta}>
            {folders.length > 0
              ? `已选 ${folders.length} 个模板 · ${totalImages} 张图`
              : '请添加模板文件夹或 ZIP'}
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
        onSubmit={handleSubmit}
      >
        <Dropzone
          onAddFiles={(files) => void addIncoming(files)}
          compact={folders.length > 0}
        />

        {folders.length > 0 ? (
          <ul className={styles.createFolderList}>
            {folders.map((folder) => (
              <li key={folder.id} className={styles.createFolderRow}>
                <label className={styles.createFolderName}>
                  <span>模板名称</span>
                  <Input
                    value={folder.name}
                    onChange={(e) =>
                      updateFolderName(folder.id, e.target.value)
                    }
                    maxLength={80}
                  />
                </label>
                <span className={styles.createFolderMeta}>
                  {folder.files.length} 张
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={`移除 ${folder.name}`}
                  onClick={() => removeFolder(folder.id)}
                >
                  <Trash size={14} />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}

        <div className={styles.createUploadMeta}>
          <Field label="分类（可选）" htmlFor="dtpl-category">
            {addingCategory ? (
              <div className={styles.createGroupRow}>
                <Input
                  id="dtpl-category"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="新分类名称"
                  disabled={categoryBusy}
                  autoFocus
                  maxLength={32}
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
                  id="dtpl-category"
                  className={styles.createGroupSelect}
                  aria-label="详情图分类"
                  value={categoryId}
                  disabled={categoryBusy}
                  placement="top"
                  onChange={(e) => setCategoryId(e.target.value)}
                >
                  <option value="">未分类</option>
                  {localCategories.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name}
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
                <button
                  type="button"
                  className={styles.createManageBtn}
                  disabled={categoryBusy || !token}
                  onClick={() => setManageOpen(true)}
                >
                  管理
                </button>
              </div>
            )}
          </Field>
          <p className={styles.createBatchHint}>
            分类会应用到本次上传的全部模板。
          </p>
        </div>

        {error ? <p className={styles.errorText}>{error}</p> : null}
      </form>

      <DetailTemplateCategoryDialog
        open={manageOpen}
        token={token}
        onOpenChange={setManageOpen}
        onChanged={() => {
          void reloadCategories().catch((err: unknown) => {
            setError(err instanceof Error ? err.message : '刷新分类失败')
          })
        }}
      />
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
        const dt = e.dataTransfer
        const raw = Array.from(dt.files ?? [])
        const zips = raw.filter(isZipArchiveFile)
        if (zips.length > 0 && zips.length === raw.length) {
          onAddFiles(zips)
          return
        }
        void filesFromDataTransfer(dt).then((images) => {
          onAddFiles(zips.length ? [...zips, ...images] : images)
        })
      }}
    >
      {compact ? (
        <p className={styles.createDropHint}>
          继续拖入文件夹 / ZIP，或追加选择
        </p>
      ) : (
        <>
          <p className={styles.createDropTitle}>拖入模板文件夹到此处</p>
          <p className={styles.createDropHint}>
            每个文件夹一个模板；也可上传含多个模板文件夹的 ZIP
          </p>
        </>
      )}
      <div className={styles.createDropActions}>
        <label
          className={cx(styles.createFileBtn, styles.createFileBtnPrimary)}
        >
          选择文件夹
          <input
            type="file"
            accept={IMAGE_ACCEPT}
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
        <label className={styles.createFileBtn}>
          选择 ZIP
          <input
            type="file"
            accept={ZIP_ACCEPT}
            multiple
            hidden
            onChange={(e) => {
              const list = Array.from(e.target.files ?? []).filter(
                isZipArchiveFile,
              )
              onAddFiles(list)
              e.target.value = ''
            }}
          />
        </label>
      </div>
    </div>
  )
}
