import { useEffect, useState } from 'react'
import type {
  DetailTemplateCategory,
  DetailTemplateDetail,
  DetailTemplateSummary,
} from '@vertexidea/shared'
import {
  Button,
  Chip,
  Drawer,
  Eye,
  ModalConfirm,
  Plus,
  SearchField,
  Trash,
  cx,
} from '@vertexidea/ui'
import {
  deleteDetailTemplate,
  fetchDetailTemplate,
  fetchDetailTemplates,
  updateDetailTemplate,
} from '../../api/resources'
import { CreateDetailTemplateDialog } from './CreateDetailTemplateDialog'
import { DetailTemplateCategoryDialog } from './DetailTemplateCategoryDialog'
import { ImageLightbox, type ImagePreview } from '../../components/ImageLightbox'
import {
  CATALOG_WALL_ASPECT,
  MediaWall,
  mediaWallAct,
} from '../../components/MediaWall'
import { MediaWallSkeleton } from '../../components/MediaWallSkeleton'
import { useApiGuard } from '../../hooks/useApiGuard'
import styles from './models.module.css'

const PAGE = 48

type Props = {
  refreshToken: number
  /** Controlled open for page-header「上传模板」. */
  uploadOpen?: boolean
  onUploadOpenChange?: (open: boolean) => void
}

export function DetailTemplateLibrary({
  refreshToken,
  uploadOpen,
  onUploadOpenChange,
}: Props) {
  const { requireToken, onError } = useApiGuard()
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  const [category, setCategory] = useState('')
  const [categories, setCategories] = useState<DetailTemplateCategory[]>([])
  const [uncategorizedCount, setUncategorizedCount] = useState(0)
  const [manageOpen, setManageOpen] = useState(false)
  const [manageToken, setManageToken] = useState('')
  const [uploadToken, setUploadToken] = useState('')
  const [localUploadOpen, setLocalUploadOpen] = useState(false)
  const [catalogTick, setCatalogTick] = useState(0)
  const createOpen = uploadOpen ?? localUploadOpen
  const setCreateOpen = onUploadOpenChange ?? setLocalUploadOpen
  const [items, setItems] = useState<DetailTemplateSummary[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [detail, setDetail] = useState<DetailTemplateDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [name, setName] = useState('')
  const [categoryDraft, setCategoryDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<DetailTemplateSummary | null>(null)
  const [preview, setPreview] = useState<ImagePreview | null>(null)
  const [previewIndex, setPreviewIndex] = useState(0)

  useEffect(() => {
    const handle = window.setTimeout(() => setDebounced(q.trim()), 200)
    return () => window.clearTimeout(handle)
  }, [q])

  useEffect(() => {
    if (!createOpen) return
    try {
      setUploadToken(requireToken())
    } catch (err) {
      setError(onError(err))
      setCreateOpen(false)
    }
  }, [createOpen, onError, requireToken, setCreateOpen])

  useEffect(() => {
    let cancel = false
    setLoading(true)
    void (async () => {
      try {
        const token = requireToken()
        const page = await fetchDetailTemplates(token, {
          q: debounced,
          category,
          limit: PAGE,
          offset: 0,
        })
        if (cancel) return
        setItems(page.items)
        setTotal(page.total)
        setCategories(page.categories)
        setUncategorizedCount(page.uncategorizedCount)
        if (
          category &&
          category !== 'none' &&
          !page.categories.some((entry) => entry.id === category)
        ) {
          setCategory('')
        }
        setError(null)
      } catch (err) {
        if (!cancel) setError(onError(err))
      } finally {
        if (!cancel) setLoading(false)
      }
    })()
    return () => {
      cancel = true
    }
  }, [catalogTick, category, debounced, onError, refreshToken, requireToken])

  useEffect(() => {
    if (!activeId) {
      setDetail(null)
      return
    }
    let cancel = false
    setDetailLoading(true)
    void (async () => {
      try {
        const token = requireToken()
        const next = await fetchDetailTemplate(token, activeId)
        if (cancel) return
        setDetail(next)
        setName(next.name)
        setCategoryDraft(next.categoryId ?? '')
        setError(null)
      } catch (err) {
        if (!cancel) setError(onError(err))
      } finally {
        if (!cancel) setDetailLoading(false)
      }
    })()
    return () => {
      cancel = true
    }
  }, [activeId, onError, refreshToken, requireToken])

  async function more() {
    setLoading(true)
    try {
      const token = requireToken()
      const page = await fetchDetailTemplates(token, {
        q: debounced,
        category,
        limit: PAGE,
        offset: items.length,
      })
      setTotal(page.total)
      setItems((current) => [...current, ...page.items])
      setError(null)
    } catch (err) {
      setError(onError(err))
    } finally {
      setLoading(false)
    }
  }

  async function saveDetail() {
    if (!detail) return
    const next = name.trim()
    if (!next) return
    const nextCategory = categoryDraft || null
    if (next === detail.name && nextCategory === detail.categoryId) return
    setBusy(true)
    try {
      const token = requireToken()
      const saved = await updateDetailTemplate(
        token,
        detail.id,
        { name: next, categoryId: nextCategory },
        crypto.randomUUID(),
      )
      setDetail({ ...detail, ...saved })
      setCatalogTick((tick) => tick + 1)
    } catch (err) {
      setError(onError(err))
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!pendingDelete) return
    setBusy(true)
    try {
      const token = requireToken()
      await deleteDetailTemplate(token, pendingDelete.id, crypto.randomUUID())
      setItems((current) => current.filter((item) => item.id !== pendingDelete.id))
      setTotal((current) => Math.max(0, current - 1))
      if (activeId === pendingDelete.id) setActiveId(null)
      setPendingDelete(null)
    } catch (err) {
      setError(onError(err))
      setPendingDelete(null)
    } finally {
      setBusy(false)
    }
  }

  const previewImages = (detail?.images ?? []).flatMap((image) =>
    image.url ? [{ url: image.url, alt: image.fileName }] : [],
  )

  return (
    <div className={styles.detailLibrary}>
      <div className={styles.detailToolbar}>
        <div className={styles.search}>
          <SearchField
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="搜索详情图模板…"
            aria-label="搜索详情图模板"
            onClear={() => setQ('')}
          />
        </div>
        <div className={styles.filters} role="group" aria-label="详情图分类">
          <Chip active={category === ''} onClick={() => setCategory('')}>
            全部
          </Chip>
          {categories.map((entry) => (
            <Chip
              key={entry.id}
              active={category === entry.id}
              onClick={() => setCategory(entry.id)}
            >
              {entry.name}
            </Chip>
          ))}
          {uncategorizedCount > 0 || category === 'none' ? (
            <Chip active={category === 'none'} onClick={() => setCategory('none')}>
              未分类
            </Chip>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              try {
                setManageToken(requireToken())
                setManageOpen(true)
              } catch (err) {
                setError(onError(err))
              }
            }}
          >
            管理分类
          </Button>
        </div>
      </div>
      {error ? <p className={styles.errorText}>{error}</p> : null}
      {loading && items.length === 0 ? (
        <MediaWallSkeleton variant="grid" aspectRatio={CATALOG_WALL_ASPECT} aria-label="正在载入详情图模板" />
      ) : items.length === 0 ? (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>
            {category || debounced ? '没有匹配的详情图模板' : '还没有详情图模板'}
          </p>
          <p>
            {category
              ? '这个分类下还没有详情图模板。'
              : '点击「上传模板」导入文件夹（每个文件夹一个模板），或在复刻台导出页存成模板。'}
          </p>
          {!category && !debounced ? (
            <div className={styles.detailMore}>
              <Button
                variant="primary"
                leadingIcon={<Plus size={14} />}
                onClick={() => {
                  try {
                    setUploadToken(requireToken())
                    setCreateOpen(true)
                  } catch (err) {
                    setError(onError(err))
                  }
                }}
              >
                上传模板
              </Button>
            </div>
          ) : null}
        </div>
      ) : (
        <MediaWall
          variant="grid"
          aria-label="详情图模板"
          items={items.map((item) => ({
            id: item.id,
            title: item.name,
            thumbUrl: item.coverUrl,
            mediaKind: 'image' as const,
            aspectRatio: CATALOG_WALL_ASPECT,
            badge: '详情图',
            badgePlacement: 'start' as const,
            badgeTone: 'neutral' as const,
            meta: item.categoryName
              ? `${item.categoryName} · ${item.imageCount} 张`
              : `${item.imageCount} 张`,
          }))}
          onItemClick={(item) => setActiveId(item.id)}
          renderActions={(item) => {
            const row = items.find((entry) => entry.id === item.id)
            if (!row) return null
            return (
              <>
                <button type="button" className={mediaWallAct.act} onClick={() => setActiveId(row.id)}>
                  <Eye size={14} />
                  查看
                </button>
                <button
                  type="button"
                  className={cx(mediaWallAct.act, mediaWallAct.danger)}
                  aria-label={`删除模板 ${row.name}`}
                  onClick={() => setPendingDelete(row)}
                >
                  <Trash size={14} />
                </button>
              </>
            )
          }}
        />
      )}
      {items.length < total ? (
        <div className={styles.detailMore}>
          <Button variant="ghost" disabled={loading} onClick={() => void more()}>
            {loading ? '加载中…' : `还有 ${total - items.length} 个`}
          </Button>
        </div>
      ) : null}

      <Drawer
        open={Boolean(activeId)}
        title={detail?.name || '详情图模板'}
        description={detail ? `${detail.imageCount} 张详情图` : detailLoading ? '正在读取…' : undefined}
        onClose={() => setActiveId(null)}
        footer={
          detail ? (
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() =>
                setPendingDelete({
                  id: detail.id,
                  name: detail.name,
                  imageCount: detail.imageCount,
                  categoryId: detail.categoryId,
                  categoryName: detail.categoryName,
                  coverUrl: detail.coverUrl,
                  sourcePacketId: detail.sourcePacketId,
                  createdAt: detail.createdAt,
                  updatedAt: detail.updatedAt,
                })
              }
            >
              删除模板
            </Button>
          ) : null
        }
      >
        {detail ? (
          <div className={styles.detailBody}>
            <label className={styles.detailName}>
              名称
              <input value={name} maxLength={80} disabled={busy} onChange={(event) => setName(event.target.value)} />
            </label>
            <label className={styles.detailName}>
              分类
              <select
                value={categoryDraft}
                disabled={busy}
                aria-label="详情图分类"
                onChange={(event) => setCategoryDraft(event.target.value)}
              >
                <option value="">未分类</option>
                {categories.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name}
                  </option>
                ))}
                {detail.categoryId && !categories.some((entry) => entry.id === detail.categoryId) ? (
                  <option value={detail.categoryId}>{detail.categoryName || '当前分类'}</option>
                ) : null}
              </select>
            </label>
            <Button
              variant="primary"
              disabled={
                busy ||
                !name.trim() ||
                (name.trim() === detail.name && (categoryDraft || null) === detail.categoryId)
              }
              onClick={() => void saveDetail()}
            >
              保存
            </Button>
            <div className={styles.detailGrid}>
              {detail.images.map((image, index) => (
                <button
                  key={image.id}
                  type="button"
                  className={styles.detailShot}
                  onClick={() => {
                    if (!image.url) return
                    setPreviewIndex(index)
                    setPreview({ url: image.url, alt: image.fileName })
                  }}
                >
                  {image.url ? <img src={image.url} alt="" /> : <span>无预览</span>}
                  <b title={image.fileName}>{image.fileName}</b>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </Drawer>

      <ModalConfirm
        open={Boolean(pendingDelete)}
        title="删除这个详情图模板？"
        description="已经用它开过的复刻项目仍保留当时复制的图片。"
        confirmLabel="删除"
        danger
        busy={busy}
        onCancel={() => { if (!busy) setPendingDelete(null) }}
        onConfirm={() => void remove()}
      />
      <DetailTemplateCategoryDialog
        open={manageOpen}
        token={manageToken}
        onOpenChange={setManageOpen}
        onChanged={() => setCatalogTick((tick) => tick + 1)}
      />
      <CreateDetailTemplateDialog
        open={createOpen}
        token={uploadToken}
        categories={categories}
        defaultCategoryId={category !== 'none' ? category : ''}
        onOpenChange={(open) => {
          if (open) {
            try {
              setUploadToken(requireToken())
            } catch (err) {
              setError(onError(err))
              return
            }
          }
          setCreateOpen(open)
        }}
        onCreated={() => {
          setCatalogTick((tick) => tick + 1)
          setError(null)
        }}
        onFailed={(message) => setError(message)}
        onCategoriesChanged={() => setCatalogTick((tick) => tick + 1)}
      />
      <ImageLightbox
        preview={preview}
        onClose={() => setPreview(null)}
        label="详情图"
        gallery={
          previewImages.length > 1
            ? {
                index: previewIndex,
                count: previewImages.length,
                onStep: (delta) => {
                  const next = (previewIndex + delta + previewImages.length) % previewImages.length
                  const image = previewImages[next]
                  if (!image) return
                  setPreviewIndex(next)
                  setPreview(image)
                },
              }
            : undefined
        }
      />
    </div>
  )
}
