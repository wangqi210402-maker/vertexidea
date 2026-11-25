import { useCallback, useEffect, useMemo, useState, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  displayFullUrl,
  displayCompactThumbUrl,
  type Asset,
  type AssetKind,
  type AssetSort,
} from '@vertexidea/shared'
import {
  Button,
  ChevronLeft,
  ChevronRight,
  Chip,
  Download,
  Drawer,
  Eye,
  Folder,
  Grid,
  IconButton,
  Layers,
  ModalConfirm,
  Page,
  Refresh,
  SearchField,
  Select,
  Toolbar,
  ToolbarRule,
  Trash,
  Video,
  cx,
} from '@vertexidea/ui'
import { deleteAsset, fetchAssets, fetchGeneratedMedia } from '../../api/resources'
import { VideoLightbox } from '../../components/VideoLightbox'
import { useApiGuard } from '../../hooks/useApiGuard'
import { formatDateTimeShort } from '../../lib/datetime'
import type { ModulePageProps } from '../../registry'
import { useMediaDownload } from '../../shell/media-transfer'
import { ImageLightbox } from '../../components/ImageLightbox'
import styles from './assets.module.css'

type ViewMode = 'grid' | 'group'
type SourceView = 'generated' | 'uploaded'
type KindFilter = '' | AssetKind

const PAGE_SIZE = 100

const KIND_CHIPS: { id: KindFilter; label: string }[] = [
  { id: '', label: '全部' },
  { id: 'image', label: '图片' },
  { id: 'video', label: '视频' },
  { id: 'file', label: '文件' },
]

const KIND_LABEL: Record<AssetKind, string> = {
  image: '图片',
  video: '视频',
  file: '文件',
  other: '其他',
}

const SORT_OPTIONS: { id: AssetSort; label: string }[] = [
  { id: 'new', label: '创作时间 · 最新' },
  { id: 'old', label: '创作时间 · 最早' },
  { id: 'big', label: '文件大小 · 从大到小' },
  { id: 'small', label: '文件大小 · 从小到大' },
]

const UNGROUPED = '未关联货号'

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / 1024).toFixed(1)} KB`
}

function formatDuration(ms: number | null | undefined): string | null {
  if (ms == null || ms <= 0) return null
  const total = Math.round(ms / 1000)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

function coverTone(asset: Asset): string {
  if (asset.kind === 'video') return styles.coverVideo!
  if (asset.kind === 'image') return styles.coverImage!
  return styles.coverFile!
}

function isFileKind(kind: AssetKind): boolean {
  return kind !== 'image' && kind !== 'video'
}

/** Card / video poster — WebP thumb only; never original as tile src. */
function assetThumb(asset: Asset): string {
  return displayCompactThumbUrl({ thumbUrl: asset.thumbUrl }) ?? ''
}

function assetFullUrl(asset: Asset): string {
  return displayFullUrl({ url: asset.url, thumbUrl: asset.thumbUrl }) ?? ''
}

type MediaPreview =
  | { kind: 'image'; id: string; url: string; alt: string }
  | { kind: 'video'; id: string; url: string; title: string; poster: string | null }

function groupKey(asset: Asset): string {
  const sku = asset.sku?.trim()
  return sku || UNGROUPED
}

type SkuGroup = {
  sku: string
  items: Asset[]
  images: number
  videos: number
  bytes: number
}

function buildGroups(items: Asset[]): SkuGroup[] {
  const map = new Map<string, Asset[]>()
  for (const item of items) {
    const key = groupKey(item)
    const list = map.get(key)
    if (list) list.push(item)
    else map.set(key, [item])
  }
  return [...map.entries()].map(([sku, list]) => ({
    sku,
    items: list,
    images: list.filter((a) => a.kind === 'image').length,
    videos: list.filter((a) => a.kind === 'video').length,
    bytes: list.reduce((sum, a) => sum + a.sizeBytes, 0),
  }))
}

function AssetCard({
  asset,
  index,
  active,
  allowDelete,
  showSize,
  onOpen,
  onDelete,
  onDownload,
}: {
  asset: Asset
  index: number
  active: boolean
  allowDelete: boolean
  showSize: boolean
  onOpen: (asset: Asset) => void
  onDelete: (asset: Asset) => void
  onDownload: (asset: Asset) => void
}) {
  const dur = formatDuration(asset.durationMs)
  const showMedia = asset.kind === 'image' || asset.kind === 'video'
  const sku = asset.sku?.trim() || '—'
  const thumb = assetThumb(asset)

  const stop = (e: MouseEvent) => e.stopPropagation()

  return (
    <article
      className={cx(styles.card, active && styles.cardOn)}
      style={{ animationDelay: `${Math.min(index, 12) * 24}ms` }}
    >
      <div className={styles.hoverActs}>
        <button
          type="button"
          className={styles.actBtn}
          aria-label="预览"
          onClick={(e) => {
            stop(e)
            onOpen(asset)
          }}
        >
          <Eye size={13} />
        </button>
        <button
          type="button"
          className={styles.actBtn}
          aria-label="下载"
          onClick={(e) => {
            stop(e)
            onDownload(asset)
          }}
        >
          <Download size={13} />
        </button>
        {allowDelete ? (
          <button
            type="button"
            className={cx(styles.actBtn, styles.actBtnDanger)}
            aria-label={`删除素材 ${asset.name}`}
            onClick={(e) => {
              stop(e)
              onDelete(asset)
            }}
          >
            <Trash size={13} />
          </button>
        ) : null}
      </div>
      <button type="button" className={styles.cardHit} onClick={() => onOpen(asset)}>
        <div className={cx(styles.cover, coverTone(asset))}>
          {showMedia ? (
            <img
              src={thumb}
              alt=""
              onError={(e) => {
                e.currentTarget.style.display = 'none'
              }}
            />
          ) : (
            <div className={styles.coverFallback}>
              <Folder size={22} />
              <span>{KIND_LABEL[asset.kind]}</span>
            </div>
          )}
          <span className={styles.kindBadge}>{KIND_LABEL[asset.kind]}</span>
          {asset.kind === 'video' ? (
            <div className={styles.videoMark} aria-hidden>
              <span>
                <Video size={14} />
              </span>
            </div>
          ) : null}
          {dur ? <span className={styles.dur}>{dur}</span> : null}
          <div className={styles.scrim}>
            <strong className={styles.scrimName} title={asset.name}>
              {asset.name}
            </strong>
            <span className={styles.scrimMeta}>
              {showSize ? `${sku} · ${formatBytes(asset.sizeBytes)}` : sku}
            </span>
          </div>
        </div>
      </button>
    </article>
  )
}

export default function AssetsPage(_props: ModulePageProps) {
  const { token, requireToken, onError } = useApiGuard()
  const { download } = useMediaDownload()
  const [items, setItems] = useState<Asset[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [source, setSource] = useState<SourceView>('generated')
  const [q, setQ] = useState('')
  const [kindFilter, setKindFilter] = useState<KindFilter>('')
  const [sort, setSort] = useState<AssetSort>('new')
  const [view, setView] = useState<ViewMode>('grid')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filePreviewId, setFilePreviewId] = useState<string | null>(null)
  const [mediaPreview, setMediaPreview] = useState<MediaPreview | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Asset | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const load = useCallback(async () => {
    setLoading(true)
    try {
      // Personal assets — guest empty (A12); no LoginGate on passive load.
      if (!token) {
        setItems([])
        setTotal(0)
        setError(null)
        setFilePreviewId(null)
        setMediaPreview(null)
        return
      }
      const historySort = sort === 'old' ? 'old' : 'new'
      const result =
        source === 'generated'
          ? await fetchGeneratedMedia(token, {
              q,
              kind: kindFilter === 'image' || kindFilter === 'video' ? kindFilter : undefined,
              sort: historySort,
              page,
              pageSize: PAGE_SIZE,
            })
          : await fetchAssets(token, {
              q,
              kind: kindFilter || undefined,
              sort,
              page,
              pageSize: PAGE_SIZE,
            })
      setItems(result.items)
      setTotal(result.total)
      setError(null)
      setFilePreviewId((cur) => {
        if (!cur) return null
        return result.items.some((a) => a.id === cur && isFileKind(a.kind)) ? cur : null
      })
      setMediaPreview((cur) => {
        if (!cur) return null
        return result.items.some((a) => a.id === cur.id) ? cur : null
      })
    } catch (err) {
      setError(onError(err))
    } finally {
      setLoading(false)
    }
  }, [token, onError, q, kindFilter, sort, source, page])

  useEffect(() => {
    void load()
  }, [load])

  const fileItems = useMemo(() => items.filter((a) => isFileKind(a.kind)), [items])
  const fileIndex = useMemo(
    () => (filePreviewId ? fileItems.findIndex((a) => a.id === filePreviewId) : -1),
    [fileItems, filePreviewId],
  )
  const fileSelected = fileIndex >= 0 ? fileItems[fileIndex] : null
  const groups = useMemo(() => buildGroups(items), [items])
  const showSize = source === 'uploaded'
  const allowDelete = source === 'uploaded'
  const kindChips =
    source === 'generated' ? KIND_CHIPS.filter((chip) => chip.id !== 'file') : KIND_CHIPS
  const sortOptions =
    source === 'generated'
      ? SORT_OPTIONS.filter((opt) => opt.id === 'new' || opt.id === 'old')
      : SORT_OPTIONS
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const emptyTitle =
    source === 'generated'
      ? q.trim() || kindFilter
        ? '没有符合条件的生成结果'
        : '还没有生成结果'
      : '没有符合条件的原图'
  const emptyHint =
    source === 'generated'
      ? q.trim() || kindFilter
        ? '换个名称或货号试试。'
        : '完成生图或视频后，全部历史会出现在这里。'
      : '这里是上传的图片和视频。'

  const chooseSource = (next: SourceView) => {
    setSource(next)
    setPage(1)
    setPendingDelete(null)
    if (next === 'generated') {
      setKindFilter((cur) => (cur === 'file' ? '' : cur))
      setSort((cur) => (cur === 'big' || cur === 'small' ? 'new' : cur))
    }
  }

  const openAsset = useCallback((asset: Asset) => {
    if (asset.kind === 'image') {
      const url = assetFullUrl(asset)
      if (!url) return
      setFilePreviewId(null)
      setMediaPreview({ kind: 'image', id: asset.id, url, alt: asset.name })
      return
    }
    if (asset.kind === 'video') {
      const url = assetFullUrl(asset)
      if (!url) return
      setFilePreviewId(null)
      const poster = assetThumb(asset)
      setMediaPreview({
        kind: 'video',
        id: asset.id,
        url,
        title: asset.name,
        poster: poster || null,
      })
      return
    }
    setMediaPreview(null)
    setFilePreviewId(asset.id)
  }, [])

  const stepFile = useCallback(
    (delta: number) => {
      if (fileIndex < 0) return
      const target = fileItems[fileIndex + delta]
      if (!target) return
      setFilePreviewId(target.id)
    },
    [fileItems, fileIndex],
  )

  useEffect(() => {
    if (!fileSelected) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        stepFile(-1)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        stepFile(1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fileSelected, stepFile])

  const confirmDelete = async () => {
    if (!pendingDelete || deleteBusy) return
    const id = pendingDelete.id
    setDeleteBusy(true)
    try {
      const token = requireToken()
      await deleteAsset(token, id, crypto.randomUUID())
      setPendingDelete(null)
      setMediaPreview((cur) => (cur?.id === id ? null : cur))
      setFilePreviewId((cur) => (cur === id ? null : cur))
      setItems((cur) => cur.filter((item) => item.id !== id))
      setTotal((count) => Math.max(0, count - 1))
    } catch (err) {
      setError(onError(err))
      setPendingDelete(null)
    } finally {
      setDeleteBusy(false)
    }
  }

  const downloadAsset = useCallback(
    (asset: Asset) => {
      const url = assetFullUrl(asset)
      if (!url) {
        setError('该素材没有可下载地址')
        return
      }
      const token = requireToken()
      void download({
        token,
        items: [{ url, filename: asset.name || 'asset' }],
        label: asset.name,
      }).catch((err) => setError(onError(err)))
    },
    [download, onError, requireToken],
  )

  return (
    <Page
      title="素材库"
      description={
        source === 'generated'
          ? '查看全部生成结果 · 按货号成组'
          : '上传的原图 · 预览、下载与删除'
      }
      data-nav-enter="fade-up"
      data-nav-exit="fade"
      actions={
        <div className={styles.pageActions}>
          <IconButton icon={Refresh} aria-label="刷新" onClick={() => void load()} />
        </div>
      }
    >
      <div className={styles.scope}>
        <Toolbar
          variant="rail"
          start={
            <>
              <div className={styles.chips} role="group" aria-label="素材来源">
                <Chip active={source === 'generated'} onClick={() => chooseSource('generated')}>
                  全部生成
                </Chip>
                <Chip active={source === 'uploaded'} onClick={() => chooseSource('uploaded')}>
                  上传的原图
                </Chip>
              </div>
              <ToolbarRule />
              <div className={styles.search}>
                <SearchField
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value)
                    setPage(1)
                  }}
                  placeholder="搜索文件名 / 货号"
                  aria-label="搜索素材"
                  onClear={() => {
                    setQ('')
                    setPage(1)
                  }}
                />
              </div>
              <ToolbarRule />
              <div className={styles.chips} role="group" aria-label="素材类型">
                {kindChips.map((chip) => (
                  <Chip
                    key={chip.label}
                    active={kindFilter === chip.id}
                    onClick={() => {
                      setKindFilter(chip.id)
                      setPage(1)
                    }}
                  >
                    {chip.label}
                  </Chip>
                ))}
              </div>
            </>
          }
          end={
            <>
            <Select
              className={styles.sort}
              aria-label="排序"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as AssetSort)
                setPage(1)
              }}
            >
              {sortOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </Select>
            <div className={styles.viewToggle} role="group" aria-label="视图">
              <IconButton
                  icon={Grid}
                aria-label="卡牌视图"
                aria-pressed={view === 'grid'}
                active={view === 'grid'}
                onClick={() => setView('grid')}
              />
              <IconButton
                icon={Layers}
                aria-label="按货号分组"
                aria-pressed={view === 'group'}
                active={view === 'group'}
                onClick={() => setView('group')}
              />
            </div>
            <span className={styles.count}>{total} 项</span>
            </>
          }
        />

        {error ? <p className={styles.flash}>{error}</p> : null}

        {loading ? (
          <p className={styles.state}>加载素材…</p>
        ) : items.length === 0 ? (
          <div className={styles.empty}>
            <div className={styles.emptyIcon}>
              <Folder size={18} />
            </div>
            <p className={styles.emptyTitle}>{emptyTitle}</p>
            <p>{emptyHint}</p>
          </div>
        ) : view === 'group' ? (
          <div className={styles.groups}>
            {groups.map((group, gi) => (
              <section
                key={group.sku}
                className={styles.group}
                style={{ animationDelay: `${Math.min(gi, 8) * 40}ms` }}
              >
                <header className={styles.groupHead}>
                  <h3 className={styles.groupSku}>{group.sku}</h3>
                  <span className={styles.groupMeta}>
                    {group.items.length} 个素材 · 图片 {group.images} · 视频 {group.videos}
                    {showSize ? ` · ${formatBytes(group.bytes)}` : ''}
                  </span>
                  <span className={styles.groupLatest}>
                    最新 {formatDateTimeShort(group.items[0]?.createdAt ?? '')}
                  </span>
                </header>
                <div className={styles.cardGrid}>
                  {group.items.map((asset, i) => (
                    <AssetCard
                      key={asset.id}
                      asset={asset}
                      index={i}
                      active={mediaPreview?.id === asset.id || filePreviewId === asset.id}
                      allowDelete={allowDelete}
                      showSize={showSize}
                      onOpen={openAsset}
                      onDelete={setPendingDelete}
                      onDownload={downloadAsset}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className={styles.cardGrid}>
            {items.map((asset, i) => (
              <AssetCard
                key={asset.id}
                asset={asset}
                index={i}
                active={mediaPreview?.id === asset.id || filePreviewId === asset.id}
                allowDelete={allowDelete}
                showSize={showSize}
                onOpen={openAsset}
                onDelete={setPendingDelete}
                onDownload={downloadAsset}
              />
            ))}
          </div>
        )}

        {total > PAGE_SIZE ? (
          <div className={styles.pager}>
            <span>
              第 {Math.min(page, pageCount)} / {pageCount} 页
            </span>
            <Button
              size="sm"
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((cur) => Math.max(1, cur - 1))}
            >
              上一页
            </Button>
            <Button
              size="sm"
              type="button"
              disabled={page >= pageCount || loading}
              onClick={() => setPage((cur) => Math.min(pageCount, cur + 1))}
            >
              下一页
            </Button>
          </div>
        ) : null}
      </div>

      {/* Portal past shell page-transition `transform` (vi-fade-up forwards):
          shared Drawer/ModalConfirm use position:fixed without their own portal. */}
      {createPortal(
        <Drawer
          open={fileSelected != null}
          title={fileSelected?.name ?? '素材预览'}
          description={
            fileSelected
              ? `${KIND_LABEL[fileSelected.kind]} · ${fileSelected.sku?.trim() || '未关联货号'} · ${formatBytes(fileSelected.sizeBytes)}`
              : undefined
          }
          onClose={() => setFilePreviewId(null)}
          footer={
            <div className={styles.nav}>
              <IconButton
                icon={ChevronLeft}
                aria-label="上一个"
                disabled={fileIndex <= 0}
                onClick={() => stepFile(-1)}
              />
              <span className={styles.navCount}>
                {fileIndex >= 0 ? `${fileIndex + 1} / ${fileItems.length}` : '—'}
              </span>
              <IconButton
                icon={ChevronRight}
                aria-label="下一个"
                disabled={fileIndex < 0 || fileIndex >= fileItems.length - 1}
                onClick={() => stepFile(1)}
              />
              <span className={styles.navSpacer} />
              <Button variant="ghost" onClick={() => setFilePreviewId(null)}>
                关闭
              </Button>
            </div>
          }
        >
          {fileSelected ? (
            <div className={styles.preview}>
              <div className={styles.stage}>
                <div className={styles.stageFallback}>
                  <Folder size={22} />
                  <span>{KIND_LABEL[fileSelected.kind]}</span>
                </div>
              </div>
              <div className={styles.detailRows}>
                <div className={styles.detailRow}>
                  <span className={styles.detailLabel}>货号</span>
                  <span className={cx(styles.detailValue, styles.mono)}>
                    {fileSelected.sku?.trim() || '—'}
                  </span>
                </div>
                <div className={styles.detailRow}>
                  <span className={styles.detailLabel}>尺寸</span>
                  <span className={styles.detailValue}>
                    {fileSelected.width ?? '—'} × {fileSelected.height ?? '—'}
                    {formatDuration(fileSelected.durationMs)
                      ? ` · ${formatDuration(fileSelected.durationMs)}`
                      : ''}
                  </span>
                </div>
                <div className={styles.detailRow}>
                  <span className={styles.detailLabel}>时间</span>
                  <span className={styles.detailValue}>
                    {formatDateTimeShort(fileSelected.createdAt)}
                  </span>
                </div>
                <div className={styles.detailRow}>
                  <span className={styles.detailLabel}>标签</span>
                  <span className={styles.detailValue}>
                    {fileSelected.tags.length ? fileSelected.tags.join(' · ') : '—'}
                  </span>
                </div>
                <div className={styles.detailRow}>
                  <span className={styles.detailLabel}>ID</span>
                  <span className={cx(styles.detailValue, styles.mono)}>{fileSelected.id}</span>
                </div>
              </div>
            </div>
          ) : null}
        </Drawer>,
        document.body,
      )}

      {mediaPreview?.kind === 'image' ? (
        <ImageLightbox
          label="素材预览"
          preview={{ url: mediaPreview.url, alt: mediaPreview.alt }}
          onClose={() => setMediaPreview(null)}
        />
      ) : null}
      {mediaPreview?.kind === 'video' ? (
        <VideoLightbox
          url={mediaPreview.url}
          title={mediaPreview.title}
          poster={mediaPreview.poster}
          label="素材视频预览"
          onClose={() => setMediaPreview(null)}
        />
      ) : null}

      {createPortal(
        <ModalConfirm
          open={pendingDelete != null}
          title="删除素材"
          description={
            pendingDelete
              ? `确认删除素材「${pendingDelete.name}」？此操作不可恢复。`
              : undefined
          }
          confirmLabel="删除"
          cancelLabel="取消"
          danger
          busy={deleteBusy}
          onConfirm={() => void confirmDelete()}
          onCancel={() => {
            if (!deleteBusy) setPendingDelete(null)
          }}
        />,
        document.body,
      )}
    </Page>
  )
}
