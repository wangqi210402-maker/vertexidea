import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  defaultTitleForAngle,
  type ProductAssetAngle,
  type ProductDetail,
} from '@vertexidea/shared'
import {
  Button,
  Dialog,
  Field,
  Input,
  Trash,
  Upload,
  cx,
} from '@vertexidea/ui'
import {
  filesFromDataTransfer,
  filesFromList,
  groupByProductFolder,
  isUploadImage,
  uploadRelativePath,
} from '../../lib/collect-upload-images'
import { CategoryPicker } from './CategoryPicker'
import {
  enqueueProductFolderUpload,
  friendlyClientError,
} from './transfer/product-upload-queue'
import { runUploadJob } from './transfer/transfer-upload-queue'
import styles from './products.module.css'

type Props = {
  open: boolean
  token: string
  onOpenChange: (open: boolean) => void
  onCreated?: (product: ProductDetail) => void
  onBrandAdded?: (brand: string) => void
}

type AssetDraft = {
  localId: string
  file: File
  previewUrl: string
  angle: ProductAssetAngle
  title: string
  isPrimary: boolean
  sortOrder: number
}

type FolderDraft = {
  id: string
  sku: string
  files: File[]
}

type FormState = {
  sku: string
  category: string
  assets: AssetDraft[]
  folders: FolderDraft[]
}

const emptyForm = (): FormState => ({
  sku: '',
  category: '',
  assets: [],
  folders: [],
})

const ANGLE_CYCLE: ProductAssetAngle[] = [
  'hero',
  'side',
  'heel',
  'toe',
  'detail',
  'sole',
  'pair',
  'other',
]

const ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'

export function UploadProductDialog({
  open,
  token,
  onOpenChange,
  onCreated,
  onBrandAdded,
}: Props) {
  const formId = useId()
  const [form, setForm] = useState<FormState>(emptyForm)
  const [alertMessage, setAlertMessage] = useState<string | null>(null)
  const [seenOpen, setSeenOpen] = useState(open)

  if (open !== seenOpen) {
    setSeenOpen(open)
    if (!open) {
      setForm((prev) => {
        prev.assets.forEach((asset) => URL.revokeObjectURL(asset.previewUrl))
        return emptyForm()
      })
    }
  }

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
        prev.assets.forEach((asset) => URL.revokeObjectURL(asset.previewUrl))
        const folders = prev.folders.map((folder) => ({
          ...folder,
          files: [...folder.files],
        }))
        for (const group of grouped) {
          const existing = folders.find((folder) => folder.sku === group.sku)
          if (existing) existing.files.push(...group.items)
          else {
            folders.push({
              id: crypto.randomUUID(),
              sku: group.sku,
              files: [...group.items],
            })
          }
        }
        return { ...prev, assets: [], folders }
      })
      return
    }
    if (form.folders.length > 0) {
      showAlert('请继续选择含商品子文件夹的文件夹，或先移除已识别的商品')
      return
    }
    setForm((prev) => {
      const start = prev.assets.length
      const nextAssets: AssetDraft[] = files.map((file, i) => {
        const angle = ANGLE_CYCLE[(start + i) % ANGLE_CYCLE.length]!
        return {
          localId: `${file.name}-${file.size}-${crypto.randomUUID().slice(0, 6)}`,
          file,
          previewUrl: URL.createObjectURL(file),
          angle,
          title: defaultTitleForAngle(angle, start + i),
          isPrimary: start === 0 && i === 0,
          sortOrder: start + i,
        }
      })
      return { ...prev, assets: [...prev.assets, ...nextAssets] }
    })
  }

  function removeAsset(localId: string) {
    setForm((prev) => {
      const target = prev.assets.find((a) => a.localId === localId)
      if (target) URL.revokeObjectURL(target.previewUrl)
      let assets = prev.assets
        .filter((a) => a.localId !== localId)
        .map((a, i) => ({ ...a, sortOrder: i }))
      if (assets.length && !assets.some((a) => a.isPrimary)) {
        assets = assets.map((a, i) => ({ ...a, isPrimary: i === 0 }))
      }
      return { ...prev, assets }
    })
  }

  function removeFolder(id: string) {
    setForm((prev) => ({
      ...prev,
      folders: prev.folders.filter((folder) => folder.id !== id),
    }))
  }

  function updateFolderSku(id: string, sku: string) {
    setForm((prev) => ({
      ...prev,
      folders: prev.folders.map((folder) =>
        folder.id === id ? { ...folder, sku } : folder,
      ),
    }))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.category.trim()) return showAlert('请选择或新增品牌')

    if (form.folders.length > 0) {
      if (form.folders.some((folder) => !folder.sku.trim())) {
        return showAlert('请填写货号')
      }
      enqueueProductFolderUpload({
        token,
        brand: form.category.trim(),
        products: form.folders.map((folder) => ({
          sku: folder.sku.trim(),
          files: folder.files,
        })),
        onCreated,
      })
      onOpenChange(false)
      return
    }

    const sku = form.sku.trim()
    if (!sku) return showAlert('请填写货号')
    if (form.assets.length === 0) return showAlert('请至少上传一张商品图')

    const category = form.category.trim()
    const assetsSnapshot = form.assets.map((asset) => ({
      file: asset.file,
      title: asset.title.trim() || defaultTitleForAngle(asset.angle, asset.sortOrder),
      angle: asset.angle,
      isPrimary: asset.isPrimary,
      sortOrder: asset.sortOrder,
    }))
    const notify = onCreated
    onOpenChange(false)

    void (async () => {
      try {
        const uploaded: {
          objectKey: string
          thumbObjectKey?: string | null
          label: string
          angle: ProductAssetAngle
          isPrimary: boolean
          sortOrder: number
        }[] = []
        const { failures } = await runUploadJob({
          token,
          label: sku,
          files: assetsSnapshot.map((asset) => asset.file),
          onUploaded: ({ objectKey, thumbObjectKey, index }) => {
            const asset = assetsSnapshot[index]!
            uploaded.push({
              objectKey,
              thumbObjectKey,
              label: asset.title,
              angle: asset.angle,
              isPrimary: asset.isPrimary,
              sortOrder: asset.sortOrder,
            })
          },
        })
        if (uploaded.length === 0) {
          throw new Error(failures[0] || '创建失败')
        }
        const { createProduct } = await import('../../api/resources')
        const product = await createProduct(
          token,
          {
            name: sku,
            sku,
            category,
            assets: uploaded,
            tags: [],
          },
          crypto.randomUUID(),
        )
        notify?.(product)
      } catch (err) {
        showAlert(friendlyClientError(err))
      }
    })()
  }

  return (
    <>
      <Dialog
        open={open}
        title="上传商品"
        onClose={() => onOpenChange(false)}
        size="md"
        footer={
          <>
            <span className={styles.uploadFootMeta}>
              {form.folders.length > 0
                ? `已选 ${form.folders.length} 个商品`
                : form.assets.length > 0
                  ? `已选 ${form.assets.length} 张`
                  : '尚未选择素材'}
            </span>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button
              variant="primary"
              leadingIcon={<Upload size={14} />}
              onClick={() => {
                const formEl = document.getElementById(formId) as HTMLFormElement | null
                formEl?.requestSubmit()
              }}
            >
              确认上传
            </Button>
          </>
        }
      >
        <form id={formId} className={styles.uploadForm} onSubmit={handleSubmit}>
          <Dropzone onAddFiles={addFiles} compact={form.assets.length > 0 || form.folders.length > 0} />

          {form.folders.length > 0 ? (
            <ul className={styles.folderList}>
              {form.folders.map((folder) => (
                <li key={folder.id} className={styles.folderRow}>
                  <label className={styles.folderSku}>
                    <span>货号</span>
                    <Input
                      value={folder.sku}
                      onChange={(e) =>
                        updateFolderSku(folder.id, e.target.value)
                      }
                    />
                  </label>
                  <span className={styles.assetMeta}>{folder.files.length} 张</span>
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
          ) : form.assets.length > 0 ? (
            <ul className={styles.assetThumbStrip}>
              {form.assets.map((asset) => (
                <li key={asset.localId} className={styles.assetThumbItem}>
                  <img src={asset.previewUrl} alt="" />
                  <button
                    type="button"
                    className={styles.assetThumbRemove}
                    aria-label="移除素材"
                    onClick={() => removeAsset(asset.localId)}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          <div className={styles.uploadMeta}>
            <Field label="品牌" htmlFor="prd-brand">
              <CategoryPicker
                token={token}
                value={form.category}
                onChange={(name) => {
                  setForm((prev) => ({ ...prev, category: name }))
                  if (name) onBrandAdded?.(name)
                }}
                onError={showAlert}
              />
            </Field>

            {form.folders.length === 0 ? (
              <Field label="货号" htmlFor="prd-sku-up">
                <Input
                  id="prd-sku-up"
                  value={form.sku}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, sku: e.target.value }))
                  }
                  placeholder="SS-2026-XXX"
                  autoComplete="off"
                />
              </Field>
            ) : (
              <p className={styles.uploadBatchHint}>
                批量模式：货号取自各文件夹名，可在上方列表修改。
              </p>
            )}
          </div>
        </form>
      </Dialog>

      {alertMessage
        ? createPortal(
            <div className={styles.alertRoot} role="alertdialog">
              <div className={styles.alertCard}>
                <p>{alertMessage}</p>
                <Button variant="primary" onClick={() => setAlertMessage(null)}>
                  知道了
                </Button>
              </div>
            </div>,
            document.body,
          )
        : null}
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
        styles.dropzone,
        compact && styles.dropzoneCompact,
        dragging && styles.dropzoneOn,
      )}
      onDragEnter={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        void filesFromDataTransfer(e.dataTransfer).then(onAddFiles)
      }}
    >
      {compact ? (
        <p className={styles.dropHint}>继续拖入，或追加文件 / 文件夹</p>
      ) : (
        <>
          <p className={styles.dropTitle}>拖入图片到此处</p>
          <p className={styles.dropHint}>
            单商品多图，或文件夹结构「品牌 / 货号 / 图片」批量上传
          </p>
        </>
      )}
      <div className={styles.dropActions}>
        <label className={styles.fileBtn}>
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
        <label className={cx(styles.fileBtn, styles.fileBtnPrimary)}>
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
