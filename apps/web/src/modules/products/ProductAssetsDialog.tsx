import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  defaultTitleForAngle,
  displayFullUrl,
  displayCompactThumbUrl,
  type Product,
  type ProductAssetAngle,
  type ProductDetail,
  type ProductDetailAsset,
} from '@vertexidea/shared'
import {
  Button,
  Check,
  createIcon,
  Drawer,
  Download,
  IconButton,
  Input,
  Trash,
  Upload,
  cx,
} from '@vertexidea/ui'

const Maximize = createIcon(
  <>
    <path d="M8 3H5a2 2 0 0 0-2 2v3" />
    <path d="M16 3h3a2 2 0 0 1 2 2v3" />
    <path d="M8 21H5a2 2 0 0 1-2-2v-3" />
    <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
  </>,
  'Maximize',
)
import {
  addProductAssets,
  deleteProductAsset,
  fetchProductDetail,
  updateProductAsset,
} from '../../api/resources'
import { getSessionToken } from '../../auth/session'
import { SignedMediaImg } from '../../components/SignedMediaImg'
import { filesFromList, isUploadImage } from '../../lib/collect-upload-images'
import { resolveSignedMediaUrl } from '../../lib/signed-url-cache'
import {
  ImageLightbox,
  type ImagePreview,
} from '../../components/ImageLightbox'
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
  const [busy, setBusy] = useState<'delete' | 'rename' | 'primary' | null>(
    null,
  )
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draftLabel, setDraftLabel] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [lightbox, setLightbox] = useState<ImagePreview | null>(null)
  const activeProductIdRef = useRef<string | null>(null)

  useEffect(() => {
    if (!open || !productId) {
      activeProductIdRef.current = null
      setDetail(null)
      setLoading(false)
      setLoadError(null)
      setLightbox(null)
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
    setLightbox(null)
    onOpenChange(false)
  }, [onOpenChange])

  const selectedAsset = useMemo(() => {
    if (!detail) return null
    return (
      detail.assets.find((a) => a.id === selectedId) ?? detail.assets[0] ?? null
    )
  }, [detail, selectedId])

  const openLightbox = useCallback(
    (asset?: ProductDetailAsset | null) => {
      const target = asset ?? selectedAsset
      if (!detail || !target) return
      const full =
        displayFullUrl({ url: target.url, thumbUrl: target.thumbUrl }) ?? ''
      if (!full) return
      // Always enlarge the original, never the web preview.
      const url = resolveSignedMediaUrl(target.objectKey, full)
      if (!url) return
      setLightbox({ url, alt: target.label || detail.name })
    },
    [detail, selectedAsset],
  )

  function applyDetail(next: ProductDetail) {
    setDetail(next)
    onChanged?.(next)
  }

  function handleAdd(files: File[]) {
    if (!detail || !token) return
    const images = files.filter(isUploadImage)
    if (images.length === 0) {
      onError?.('请选择图片文件')
      return
    }
    const productId = detail.id
    const start = detail.assets.length
    const label = detail.sku || detail.name
    const authToken = token
    const notify = onChanged
    const fail = onError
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
          token: authToken,
          label,
          files: images,
          onUploaded: ({ objectKey, thumbObjectKey, index }) => {
            const angle = angles[(start + index) % angles.length]!
            uploaded.push({
              objectKey,
              thumbObjectKey,
              label: defaultTitleForAngle(angle, start + index),
              angle,
              isPrimary: false,
              sortOrder: start + index,
            })
          },
        })
        if (uploaded.length === 0) throw new Error(failures[0] || '上传失败')
        const next = await addProductAssets(
          authToken,
          productId,
          { assets: uploaded },
          crypto.randomUUID(),
        )
        notify?.(next)
      } catch (err) {
        fail?.(err instanceof Error ? err.message : '添加失败')
      }
    })()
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

  const heroKey =
    selectedAsset?.thumbObjectKey ||
    selectedAsset?.objectKey ||
    detail?.coverThumbObjectKey ||
    detail?.coverObjectKey
  const heroUrl = displayCompactThumbUrl({
    thumbUrl: selectedAsset?.thumbUrl,
    coverUrl: detail?.coverUrl,
  })

  return (
    <>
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
          <div className={styles.detailCoverWrap}>
            <button
              type="button"
              className={styles.detailCover}
              aria-label="双击放大预览"
              title="双击放大"
              onDoubleClick={() => openLightbox()}
            >
              <SignedMediaImg
                objectKey={heroKey}
                src={heroUrl}
                alt=""
                fallback={
                  <div className={styles.coverFallback}>
                    <span>无封面</span>
                  </div>
                }
              />
            </button>
            <IconButton
              className={styles.detailCoverZoom}
              icon={Maximize}
              aria-label="放大预览"
              title="放大预览"
              disabled={!heroUrl}
              onClick={() => openLightbox()}
            />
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
                    title="双击放大"
                    onClick={() => setSelectedId(asset.id)}
                    onDoubleClick={() => {
                      setSelectedId(asset.id)
                      openLightbox(asset)
                    }}
                  >
                    <SignedMediaImg
                      objectKey={asset.thumbObjectKey || asset.objectKey}
                      src={displayCompactThumbUrl({
                        thumbUrl: asset.thumbUrl,
                      })}
                      alt=""
                      fallback={
                        <span className={styles.coverFallback}>
                          <span>加载失败</span>
                        </span>
                      }
                    />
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
    <ImageLightbox
      label="商品素材预览"
      preview={lightbox}
      onClose={() => setLightbox(null)}
    />
    </>
  )
}
