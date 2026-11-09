import { useCallback, useEffect, useRef, useState } from 'react'
import {
  defaultTitleForAngle,
  type Product,
  type ProductAssetAngle,
  type ProductDetail,
  type ProductDetailAsset,
} from '@vertexidea/shared'
import {
  Button,
  Check,
  Drawer,
  Download,
  Input,
  Trash,
  Upload,
  cx,
} from '@vertexidea/ui'
import {
  addProductAssets,
  deleteProductAsset,
  fetchProductDetail,
  updateProductAsset,
} from '../../api/resources'
import { getSessionToken } from '../../auth/session'
import { filesFromList, isUploadImage } from '../../lib/collect-upload-images'
import { runUploadJob } from './transfer/transfer-upload-queue'
import styles from './products.module.css'

type Props = {
  open: boolean
  token: string
  productId: string | null
  preview?: Product | null
  onOpenChange: (open: boolean) => void
  onChanged?: (product: ProductDetail) => void
  onDownload?: (product: ProductDetail) => void
  onError?: (message: string) => void
}

export function ProductAssetsDialog({
  open,
  token,
  productId,
  preview,
  onOpenChange,
  onChanged,
  onDownload,
  onError,
}: Props) {
  const [detail, setDetail] = useState<ProductDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'add' | 'delete' | 'rename' | 'primary' | null>(
    null,
  )
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftLabel, setDraftLabel] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const activeProductIdRef = useRef<string | null>(null)

  useEffect(() => {
    if (!open || !productId) {
      activeProductIdRef.current = null
      setDetail(null)
      setLoading(false)
      setLoadError(null)
      return
    }
    const authToken = token || getSessionToken() || ''
    if (!authToken) {
      activeProductIdRef.current = null
      setDetail(null)
      setLoading(false)
      setLoadError('未登录，无法加载素材')
      return
    }
    const requestId = productId
    activeProductIdRef.current = requestId
    setLoading(true)
    setLoadError(null)
    void fetchProductDetail(authToken, requestId)
      .then((full) => {
        if (activeProductIdRef.current !== requestId) return
        setDetail(full)
        setSelectedId(full.assets[0]?.id ?? null)
        setLoadError(null)
        setLoading(false)
      })
      .catch((err) => {
        if (activeProductIdRef.current !== requestId) return
        const message = err instanceof Error ? err.message : '加载素材失败'
        setDetail(null)
        setLoadError(message)
        setLoading(false)
        onError?.(message)
      })
    // onError omitted: parent often passes an unstable inline callback.
  }, [open, productId, token])

  const handleClose = useCallback(() => {
    onOpenChange(false)
  }, [onOpenChange])

  function applyDetail(next: ProductDetail) {
    setDetail(next)
    onChanged?.(next)
  }

  async function handleAdd(files: File[]) {
    if (!detail || !token) return
    const images = files.filter(isUploadImage)
    if (images.length === 0) {
      onError?.('请选择图片文件')
      return
    }
    setBusy('add')
    try {
      const angles: ProductAssetAngle[] = [
        'hero',
        'side',
        'heel',
        'toe',
        'detail',
        'sole',
        'pair',
        'other',
      ]
      const start = detail.assets.length
      const uploaded: {
        objectKey: string
        label: string
        angle: ProductAssetAngle
        isPrimary: boolean
        sortOrder: number
      }[] = []
      const { failures } = await runUploadJob({
        token,
        label: detail.sku || detail.name,
        files: images,
        onUploaded: ({ objectKey, index }) => {
          const angle = angles[(start + index) % angles.length]!
          uploaded.push({
            objectKey,
            label: defaultTitleForAngle(angle, start + index),
            angle,
            isPrimary: false,
            sortOrder: start + index,
          })
        },
      })
      if (uploaded.length === 0) throw new Error(failures[0] || '上传失败')
      const next = await addProductAssets(
        token,
        detail.id,
        { assets: uploaded },
        crypto.randomUUID(),
      )
      applyDetail(next)
    } catch (err) {
      onError?.(err instanceof Error ? err.message : '添加失败')
    } finally {
      setBusy(null)
    }
  }

  async function handleDelete(asset: ProductDetailAsset) {
    if (!detail || !token) return
    if (!window.confirm(`确定删除「${asset.label}」？`)) return
    setBusy('delete')
    try {
      const next = await deleteProductAsset(
        token,
        detail.id,
        asset.id,
        crypto.randomUUID(),
      )
      applyDetail(next)
      setSelectedId(next.assets[0]?.id ?? null)
    } catch (err) {
      onError?.(err instanceof Error ? err.message : '删除失败')
    } finally {
      setBusy(null)
    }
  }

  async function handleRename(asset: ProductDetailAsset) {
    if (!detail || !token) return
    const label = draftLabel.trim()
    if (!label) {
      onError?.('名称不能为空')
      return
    }
    setBusy('rename')
    try {
      const next = await updateProductAsset(token, detail.id, asset.id, {
        label,
      })
      applyDetail(next)
      setEditingId(null)
    } catch (err) {
      onError?.(err instanceof Error ? err.message : '重命名失败')
    } finally {
      setBusy(null)
    }
  }

  async function handleSetPrimary(asset: ProductDetailAsset) {
    if (!detail || !token || asset.isPrimary) return
    setBusy('primary')
    try {
      const next = await updateProductAsset(token, detail.id, asset.id, {
        isPrimary: true,
      })
      applyDetail(next)
    } catch (err) {
      onError?.(err instanceof Error ? err.message : '设为主图失败')
    } finally {
      setBusy(null)
    }
  }

  const title = detail?.name ?? preview?.name ?? '商品素材'
  const description = detail
    ? `${detail.sku || detail.id}${detail.category ? ` · ${detail.category}` : ''}`
    : preview?.sku || preview?.id

  return (
    <Drawer
      open={open}
      title={title}
      description={description}
      onClose={handleClose}
      footer={
        <>
          <label className={cx(styles.fileBtn, busy && styles.fileBtnDisabled)}>
            <Upload size={14} />
            添加素材
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              multiple
              hidden
              disabled={Boolean(busy)}
              onChange={(e) => {
                const files = filesFromList(e.target.files)
                e.target.value = ''
                void handleAdd(files)
              }}
            />
          </label>
          {detail && onDownload ? (
            <Button
              variant="ghost"
              leadingIcon={<Download size={14} />}
              disabled={Boolean(busy)}
              onClick={() => onDownload(detail)}
            >
              下载
            </Button>
          ) : null}
          <Button variant="ghost" onClick={handleClose}>
            关闭
          </Button>
        </>
      }
    >
      {loading && !detail ? (
        <p className={styles.state}>加载素材…</p>
      ) : detail ? (
        <div className={styles.detail}>
          <div className={styles.detailCover}>
            {detail.coverUrl ? (
              <img src={detail.coverUrl} alt="" />
            ) : (
              <div className={styles.coverFallback}>
                <span>无封面</span>
              </div>
            )}
          </div>
          <ul className={styles.assetManageList}>
            {detail.assets.map((asset) => {
              const selected = selectedId === asset.id
              const editing = editingId === asset.id
              return (
                <li
                  key={asset.id}
                  className={cx(
                    styles.assetManageRow,
                    selected && styles.assetManageOn,
                  )}
                >
                  <button
                    type="button"
                    className={styles.assetManageThumb}
                    onClick={() => setSelectedId(asset.id)}
                  >
                    <img src={asset.url} alt="" />
                  </button>
                  <div className={styles.assetManageBody}>
                    {editing ? (
                      <form
                        className={styles.assetRenameForm}
                        onSubmit={(e) => {
                          e.preventDefault()
                          void handleRename(asset)
                        }}
                      >
                        <Input
                          value={draftLabel}
                          onChange={(e) => setDraftLabel(e.target.value)}
                          aria-label="素材名称"
                          autoFocus
                        />
                        <Button type="submit" size="sm" disabled={busy === 'rename'}>
                          保存
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditingId(null)}
                        >
                          取消
                        </Button>
                      </form>
                    ) : (
                      <>
                        <button
                          type="button"
                          className={styles.assetManageLabel}
                          onClick={() => {
                            setEditingId(asset.id)
                            setDraftLabel(asset.label)
                          }}
                        >
                          {asset.label}
                          {asset.isPrimary ? ' · 主图' : ''}
                        </button>
                        <span className={styles.assetMeta}>
                          {asset.angle || '素材'}
                        </span>
                      </>
                    )}
                  </div>
                  <div className={styles.assetManageActs}>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={Boolean(busy) || asset.isPrimary}
                      aria-label="设为主图"
                      onClick={() => void handleSetPrimary(asset)}
                    >
                      <Check size={14} />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={Boolean(busy)}
                      aria-label={`删除 ${asset.label}`}
                      onClick={() => void handleDelete(asset)}
                    >
                      <Trash size={14} />
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
          {detail.assets.length === 0 ? (
            <p className={styles.hint}>暂无素材，请添加图片</p>
          ) : null}
        </div>
      ) : (
        <p className={styles.state}>
          {loadError
            ? `无法加载商品：${loadError}`
            : !token
              ? '未登录，无法加载素材'
              : '无法加载商品'}
        </p>
      )}
    </Drawer>
  )
}
