import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type ChangeEvent,
} from 'react'
import type { Asset, Product, ProductDetail } from '@vertexidea/shared'
import {
  Button,
  Check,
  ChevronLeft,
  IconButton,
  Package,
  SearchField,
  Upload,
  X,
  cx,
} from '@vertexidea/ui'
import {
  createAsset,
  fetchAssets,
  fetchProductDetail,
  fetchProducts,
} from '../../api/resources'
import { uploadFileWithProgress } from '../../api/upload'
import type { MediaRef } from './media-ref'
import styles from './ref-media-picker.module.css'

export type RefPickerSlot = 'shoe' | 'apparel' | 'face' | 'video'

type TabId = 'upload' | 'library'

type Props = {
  open: boolean
  slot: RefPickerSlot
  selectedIds: ReadonlySet<string>
  requireToken: () => string
  onError: (err: unknown) => string
  onClose: () => void
  /** Called for each picked ref (upload / asset / product). */
  onPick: (refs: MediaRef[]) => void
}

const SLOT_TITLE: Record<RefPickerSlot, string> = {
  shoe: '选择鞋子图',
  apparel: '选择衣服图',
  face: '选择人脸图',
  video: '选择参考视频',
}

function isImageSlot(slot: RefPickerSlot): boolean {
  return slot !== 'video'
}

function assetToMediaRef(asset: Asset, source: 'upload' | 'asset'): MediaRef {
  return {
    id: asset.id,
    url: asset.url,
    name: asset.name,
    kind: asset.kind === 'video' ? 'video' : 'image',
    source,
  }
}

export function RefMediaPickerDrawer({
  open,
  slot,
  selectedIds,
  requireToken,
  onError,
  onClose,
  onPick,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [tab, setTab] = useState<TabId>('upload')
  const [dragOver, setDragOver] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<string | null>(null)
  const [localError, setLocalError] = useState<string | null>(null)

  const [productQ, setProductQ] = useState('')
  const [products, setProducts] = useState<Product[]>([])
  const [loadingProducts, setLoadingProducts] = useState(false)
  const [activeProduct, setActiveProduct] = useState<ProductDetail | null>(null)
  const [loadingDetail, setLoadingDetail] = useState(false)
  const [pickedShotIds, setPickedShotIds] = useState<Set<string>>(() => new Set())

  const [videoAssets, setVideoAssets] = useState<Asset[]>([])
  const [loadingVideos, setLoadingVideos] = useState(false)

  const imageMode = isImageSlot(slot)
  const accept = imageMode ? 'image/*' : 'video/*'

  useEffect(() => {
    if (!open) return
    setTab('upload')
    setLocalError(null)
    setUploadProgress(null)
    setActiveProduct(null)
    setPickedShotIds(new Set())
    setProductQ('')
    setDragOver(false)
  }, [open, slot])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const loadProducts = useCallback(
    async (q: string) => {
      setLoadingProducts(true)
      setLocalError(null)
      try {
        const token = requireToken()
        const page = await fetchProducts(token, {
          q: q.trim() || undefined,
          pageSize: 48,
        })
        setProducts(page.items)
      } catch (err) {
        setLocalError(onError(err))
      } finally {
        setLoadingProducts(false)
      }
    },
    [requireToken, onError],
  )

  const loadVideos = useCallback(async () => {
    setLoadingVideos(true)
    setLocalError(null)
    try {
      const token = requireToken()
      const page = await fetchAssets(token, {
        kind: 'video',
        pageSize: 40,
      })
      setVideoAssets(page.items)
    } catch (err) {
      setLocalError(onError(err))
    } finally {
      setLoadingVideos(false)
    }
  }, [requireToken, onError])

  useEffect(() => {
    if (!open || tab !== 'library') return
    if (imageMode) void loadProducts('')
    else void loadVideos()
  }, [open, tab, imageMode, slot, loadProducts, loadVideos])

  const openProduct = async (productId: string) => {
    setLoadingDetail(true)
    setLocalError(null)
    setPickedShotIds(new Set())
    try {
      const token = requireToken()
      const detail = await fetchProductDetail(token, productId)
      setActiveProduct(detail)
    } catch (err) {
      setLocalError(onError(err))
    } finally {
      setLoadingDetail(false)
    }
  }

  const uploadFiles = async (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => {
      if (imageMode) return f.type.startsWith('image/')
      return f.type.startsWith('video/')
    })
    if (list.length === 0) {
      setLocalError(imageMode ? '请选择图片文件' : '请选择视频文件')
      return
    }
    if (!imageMode && list.length > 1) {
      setLocalError('参考视频一次只能上传一个')
      return
    }

    setUploading(true)
    setLocalError(null)
    const created: MediaRef[] = []
    try {
      const token = requireToken()
      for (let i = 0; i < list.length; i++) {
        const file = list[i]!
        setUploadProgress(`上传中 ${i + 1}/${list.length}…`)
        const uploaded = await uploadFileWithProgress(
          token,
          file,
          imageMode ? 'image' : 'video',
          {
            onProgress: (p) => {
              setUploadProgress(
                `上传中 ${i + 1}/${list.length} · ${p.percent}%`,
              )
            },
          },
        )
        const asset = await createAsset(
          token,
          {
            name: file.name,
            kind: imageMode ? 'image' : 'video',
            mimeType: uploaded.contentType,
            sizeBytes: uploaded.sizeBytes,
            objectKey: uploaded.key,
            tags: ['videogen', 'upload'],
          },
          crypto.randomUUID(),
        )
        created.push(assetToMediaRef(asset, 'upload'))
      }
      if (created.length > 0) {
        onPick(created)
        if (!imageMode) onClose()
      }
      setUploadProgress(
        created.length > 0 ? `已添加 ${created.length} 个文件` : null,
      )
    } catch (err) {
      setLocalError(onError(err))
      setUploadProgress(null)
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (files && files.length > 0) void uploadFiles(files)
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    if (uploading) return
    if (e.dataTransfer.files?.length) void uploadFiles(e.dataTransfer.files)
  }

  const toggleShot = (id: string) => {
    setPickedShotIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const confirmProductShots = () => {
    if (!activeProduct) return
    const refs: MediaRef[] = activeProduct.assets
      .filter((a) => pickedShotIds.has(a.id) && a.url.trim())
      .map((a) => ({
        id: a.id,
        url: a.url,
        name: a.label || activeProduct.name,
        kind: 'image' as const,
        source: 'product' as const,
      }))
    if (refs.length === 0) {
      setLocalError('请至少选择一张商品图')
      return
    }
    onPick(refs)
    onClose()
  }

  const pickVideoAsset = (asset: Asset) => {
    onPick([assetToMediaRef(asset, 'asset')])
    onClose()
  }

  const libraryTabLabel = imageMode ? '商品库' : '素材库'

  const footer =
    tab === 'library' && imageMode && activeProduct ? (
      <div className={styles.footerRow}>
        <Button variant="ghost" onClick={onClose}>
          取消
        </Button>
        <Button
          onClick={confirmProductShots}
          disabled={pickedShotIds.size === 0}
        >
          添加{pickedShotIds.size > 0 ? ` (${pickedShotIds.size})` : ''}
        </Button>
      </div>
    ) : (
      <div className={styles.footerRow}>
        <Button variant="ghost" onClick={onClose}>
          关闭
        </Button>
      </div>
    )

  if (!open) return null

  const description = imageMode
    ? '本地上传或从商品库选择'
    : '本地上传或从素材库选择参考视频'

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onClick={onClose}
    >
      <div
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="videogen-ref-picker-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className={styles.header}>
          <div className={styles.heading}>
            <h2 id="videogen-ref-picker-title" className={styles.title}>
              {SLOT_TITLE[slot]}
            </h2>
            <p className={styles.desc}>{description}</p>
          </div>
          <IconButton icon={X} aria-label="关闭" onClick={onClose} />
        </header>

        <div className={styles.body}>
          <div className={styles.tabs} role="tablist" aria-label="素材来源">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'upload'}
              className={cx(styles.tab, tab === 'upload' && styles.tabOn)}
              onClick={() => setTab('upload')}
            >
              本地上传
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'library'}
              className={cx(styles.tab, tab === 'library' && styles.tabOn)}
              onClick={() => setTab('library')}
            >
              {libraryTabLabel}
            </button>
          </div>

          {localError ? (
            <p className={styles.uploadError}>{localError}</p>
          ) : null}

          {tab === 'upload' ? (
            <div role="tabpanel" className={styles.uploadPanel}>
              <input
                ref={fileInputRef}
                type="file"
                className={styles.hiddenInput}
                accept={accept}
                multiple={imageMode}
                onChange={onFileChange}
                disabled={uploading}
              />
              <div
                className={cx(styles.dropzone, dragOver && styles.dropzoneDrag)}
                role="button"
                tabIndex={0}
                aria-label={
                  imageMode ? '点击或拖拽上传图片' : '点击或拖拽上传视频'
                }
                onClick={() => {
                  if (!uploading) fileInputRef.current?.click()
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    if (!uploading) fileInputRef.current?.click()
                  }
                }}
                onDragEnter={(e) => {
                  e.preventDefault()
                  setDragOver(true)
                }}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragOver(true)
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={onDrop}
              >
                <span className={styles.dropzoneIconWell} aria-hidden>
                  <Upload size={26} />
                </span>
                <div className={styles.dropzoneCopy}>
                  <p className={styles.dropzoneTitle}>
                    {uploading
                      ? '上传中…'
                      : dragOver
                        ? imageMode
                          ? '松开以上传图片'
                          : '松开以上传视频'
                        : imageMode
                          ? '点击或拖拽图片到此处'
                          : '点击或拖拽视频到此处'}
                  </p>
                  <p className={styles.dropzoneHint}>
                    {imageMode
                      ? '支持 JPG / PNG / WEBP，可一次多张；上传后自动加入参考槽'
                      : '支持常见视频格式；一次仅一个参考视频'}
                  </p>
                </div>
                {!uploading ? (
                  <span className={styles.dropzoneAction}>
                    {imageMode ? '选择图片' : '选择视频'}
                  </span>
                ) : null}
              </div>
              {uploadProgress ? (
                <p className={styles.uploadStatus}>{uploadProgress}</p>
              ) : null}
            </div>
          ) : imageMode ? (
            <div role="tabpanel">
              {activeProduct ? (
                <>
                  <div className={styles.detailHead}>
                    <button
                      type="button"
                      className={styles.backBtn}
                      onClick={() => {
                        setActiveProduct(null)
                        setPickedShotIds(new Set())
                      }}
                    >
                      <ChevronLeft size={16} aria-hidden />
                      返回
                    </button>
                    <h3 className={styles.detailTitle}>{activeProduct.name}</h3>
                  </div>
                  {loadingDetail ? (
                    <p className={styles.empty}>加载商品素材…</p>
                  ) : activeProduct.assets.length === 0 ? (
                    <p className={styles.empty}>该商品暂无素材</p>
                  ) : (
                    <div className={styles.shotGrid} aria-label="商品素材">
                      {activeProduct.assets.map((shot) => {
                        const on = pickedShotIds.has(shot.id)
                        const already = selectedIds.has(shot.id)
                        return (
                          <button
                            key={shot.id}
                            type="button"
                            className={cx(styles.shot, on && styles.shotOn)}
                            aria-pressed={on}
                            aria-label={shot.label || '商品图'}
                            onClick={() => toggleShot(shot.id)}
                          >
                            {shot.url ? (
                              <img src={shot.url} alt="" />
                            ) : (
                              <span />
                            )}
                            {on || already ? (
                              <span className={styles.shotCheck} aria-hidden>
                                <Check size={12} />
                              </span>
                            ) : null}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className={styles.searchRow}>
                    <SearchField
                      value={productQ}
                      onChange={(e) => setProductQ(e.target.value)}
                      onClear={() => setProductQ('')}
                      placeholder="搜索商品"
                      aria-label="搜索商品"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          void loadProducts(productQ)
                        }
                      }}
                    />
                  </div>
                  {loadingProducts ? (
                    <p className={styles.empty}>加载商品…</p>
                  ) : products.length === 0 ? (
                    <p className={styles.empty}>暂无商品 — 请先在商品库上传</p>
                  ) : (
                    <div className={styles.productGrid} aria-label="商品列表">
                      {products.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className={styles.productCard}
                          onClick={() => void openProduct(p.id)}
                        >
                          {p.coverUrl ? (
                            <img
                              className={styles.productThumb}
                              src={p.coverUrl}
                              alt=""
                            />
                          ) : (
                            <span className={styles.productThumbEmpty}>
                              <Package size={18} aria-hidden />
                            </span>
                          )}
                          <span className={styles.productMeta}>
                            <strong>{p.name}</strong>
                            <span>{p.assetCount} 张</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <div role="tabpanel">
              {loadingVideos ? (
                <p className={styles.empty}>加载素材…</p>
              ) : videoAssets.length === 0 ? (
                <p className={styles.empty}>暂无视频素材</p>
              ) : (
                <div className={styles.assetList} aria-label="视频素材">
                  {videoAssets.map((a) => {
                    const on = selectedIds.has(a.id)
                    return (
                      <button
                        key={a.id}
                        type="button"
                        className={cx(
                          styles.assetRow,
                          on && styles.assetRowOn,
                        )}
                        onClick={() => pickVideoAsset(a)}
                      >
                        {a.url ? (
                          <video
                            src={a.url}
                            muted
                            playsInline
                            preload="metadata"
                          />
                        ) : (
                          <span />
                        )}
                        <div>
                          <strong>{a.name}</strong>
                          <span>
                            视频 · {Math.round(a.sizeBytes / 1024)} KB
                          </span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <footer className={styles.footer}>{footer}</footer>
      </div>
    </div>
  )
}
