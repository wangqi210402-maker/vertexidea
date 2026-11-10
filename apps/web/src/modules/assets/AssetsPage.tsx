import { useCallback, useEffect, useMemo, useState, type FormEvent, type MouseEvent } from 'react'
import type { Asset, AssetKind, AssetSort } from '@vertexidea/shared'
import {
  Button,
  ChevronLeft,
  ChevronRight,
  Chip,
  Download,
  Drawer,
  Eye,
  Field,
  Folder,
  Grid,
  IconButton,
  Input,
  Layers,
  ModalConfirm,
  Page,
  Plus,
  Refresh,
  SearchField,
  Select,
  Toolbar,
  ToolbarRule,
  Trash,
  Upload,
  Video,
  cx,
} from '@vertexidea/ui'
import { createAsset, deleteAsset, fetchAssets } from '../../api/resources'
import { VideoLightbox } from '../../components/VideoLightbox'
import { useApiGuard } from '../../hooks/useApiGuard'
import type { ModulePageProps } from '../../registry'
import { useMediaDownload, useMediaUpload } from '../../shell/media-transfer'
import { JobOutputLightbox } from '../jobs/JobOutputLightbox'
import styles from './assets.module.css'

type ViewMode = 'grid' | 'group'
type KindFilter = '' | AssetKind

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

function formatWhen(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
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

/** Card / video poster. Unsigned `.mp4` paths swap to a sibling webp; signed URLs keep `thumbUrl`. */
function assetThumb(asset: Asset): string {
  if (asset.kind === 'video' && asset.url.endsWith('.mp4')) {
    return asset.url.replace(/\.mp4$/, '.webp')
  }
  return asset.thumbUrl || asset.url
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
  onOpen,
  onDelete,
  onDownload,
}: {
  asset: Asset
  index: number
  active: boolean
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
              {sku} · {formatBytes(asset.sizeBytes)}
            </span>
          </div>
        </div>
      </button>
    </article>
  )
}

export default function AssetsPage(_props: ModulePageProps) {
  const { requireToken, onError } = useApiGuard()
  const { download } = useMediaDownload()
  const { runUpload } = useMediaUpload()
  const [items, setItems] = useState<Asset[]>([])
  const [total, setTotal] = useState(0)
  const [q, setQ] = useState('')
  const [kindFilter, setKindFilter] = useState<KindFilter>('')
  const [sort, setSort] = useState<AssetSort>('new')
  const [view, setView] = useState<ViewMode>('grid')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [sku, setSku] = useState('')
  const [kind, setKind] = useState<'image' | 'video' | 'file'>('image')
  const [file, setFile] = useState<File | null>(null)
  const [pending, setPending] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [filePreviewId, setFilePreviewId] = useState<string | null>(null)
  const [mediaPreview, setMediaPreview] = useState<MediaPreview | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Asset | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const token = requireToken()
      const page = await fetchAssets(token, {
        q,
        kind: kindFilter || undefined,
        sort,
        pageSize: 100,
      })
      setItems(page.items)
      setTotal(page.total)
      setError(null)
      setFilePreviewId((cur) => {
        if (!cur) return null
        return page.items.some((a) => a.id === cur && isFileKind(a.kind)) ? cur : null
      })
      setMediaPreview((cur) => {
        if (!cur) return null
        return page.items.some((a) => a.id === cur.id) ? cur : null
      })
    } catch (err) {
      setError(onError(err))
    } finally {
      setLoading(false)
    }
  }, [requireToken, onError, q, kindFilter, sort])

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

  const openAsset = useCallback((asset: Asset) => {
    if (asset.kind === 'image') {
      setFilePreviewId(null)
      setMediaPreview({ kind: 'image', id: asset.id, url: asset.url, alt: asset.name })
      return
    }
    if (asset.kind === 'video') {
      setFilePreviewId(null)
      const poster = assetThumb(asset)
      setMediaPreview({
        kind: 'video',
        id: asset.id,
        url: asset.url,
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
      const url = asset.url?.trim()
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

  const onCreate = async (e: FormEvent) => {
    e.preventDefault()
    if (!file) {
      setError('请选择要上传的文件')
      return
    }
    setPending(true)
    try {
      const token = requireToken()
      const displayName = name.trim() || file.name
      const { keys, failures } = await runUpload({
        token,
        label: displayName,
        files: [file],
        kind,
        withPreview: kind === 'image',
        onUploaded: async (result) => {
          const asset = await createAsset(
            token,
            {
              name: displayName,
              kind,
              mimeType: file.type || 'application/octet-stream',
              sizeBytes: file.size,
              objectKey: result.objectKey,
              thumbObjectKey: result.thumbObjectKey,
              sku: sku.trim() || null,
              tags: ['upload'],
            },
            crypto.randomUUID(),
          )
          openAsset(asset)
        },
      })
      if (!keys[0] || failures.length > 0) {
        throw new Error(failures[0] || '上传失败')
      }
      setName('')
      setSku('')
      setFile(null)
      setCreateOpen(false)
      await load()
    } catch (err) {
      setError(onError(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <Page
      title="素材库"
      description="生成结果自动入库 · 规整卡牌与货号成组"
      data-nav-enter="fade-up"
      data-nav-exit="fade"
      actions={
        <div className={styles.pageActions}>
          <IconButton icon={Refresh} aria-label="刷新" onClick={() => void load()} />
          <Button
            variant="primary"
            leadingIcon={<Upload size={14} />}
            onClick={() => setCreateOpen(true)}
          >
            登记素材
          </Button>
        </div>
      }
    >
      <div className={styles.scope}>
        <Toolbar
          variant="rail"
          start={
            <>
              <div className={styles.search}>
                <SearchField
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="搜索文件名 / 货号"
                  aria-label="搜索素材"
                  onClear={() => setQ('')}
                />
              </div>
              <ToolbarRule />
              <div className={styles.chips} role="group" aria-label="素材类型">
                {KIND_CHIPS.map((chip) => (
                  <Chip
                    key={chip.label}
                    active={kindFilter === chip.id}
                    onClick={() => setKindFilter(chip.id)}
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
              onChange={(e) => setSort(e.target.value as AssetSort)}
            >
              {SORT_OPTIONS.map((opt) => (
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
            <p className={styles.emptyTitle}>没有符合条件的素材</p>
            <p>换个文件名或货号试试，或登记新素材。</p>
            <div className={styles.emptyActions}>
              <Button variant="primary" onClick={() => setCreateOpen(true)}>
                登记素材
              </Button>
            </div>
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
                    {group.items.length} 个素材 · 图片 {group.images} · 视频{' '}
                    {group.videos} · {formatBytes(group.bytes)}
                  </span>
                  <span className={styles.groupLatest}>
                    最新 {formatWhen(group.items[0]?.createdAt ?? '')}
                  </span>
                </header>
                <div className={styles.cardGrid}>
                  {group.items.map((asset, i) => (
                    <AssetCard
                      key={asset.id}
                      asset={asset}
                      index={i}
                      active={mediaPreview?.id === asset.id || filePreviewId === asset.id}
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
                onOpen={openAsset}
                onDelete={setPendingDelete}
                onDownload={downloadAsset}
              />
            ))}
          </div>
        )}
      </div>

      <Drawer
        open={createOpen}
        title="登记素材"
        description="文件直传对象存储（TOS），API 只签发上传地址"
        onClose={() => setCreateOpen(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              取消
            </Button>
            <Button
              variant="primary"
              leadingIcon={<Plus size={14} />}
              disabled={pending || !file}
              onClick={() => {
                const form = document.getElementById('ast-create-form') as HTMLFormElement | null
                form?.requestSubmit()
              }}
            >
              {pending ? '上传中…' : '上传'}
            </Button>
          </>
        }
      >
        <form id="ast-create-form" className={styles.formGrid} onSubmit={(e) => void onCreate(e)}>
          <Field label="文件" htmlFor="ast-file">
            <Input
              id="ast-file"
              type="file"
              accept={
                kind === 'video'
                  ? 'video/mp4,video/webm,video/quicktime'
                  : kind === 'image'
                    ? 'image/jpeg,image/png,image/webp,image/gif'
                    : undefined
              }
              required
              onChange={(e) => {
                const next = e.target.files?.[0] ?? null
                setFile(next)
                if (next && !name.trim()) setName(next.name.replace(/\.[^.]+$/, ''))
              }}
            />
          </Field>
          <Field label="名称" htmlFor="ast-name">
            <Input
              id="ast-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </Field>
          <Field label="货号" htmlFor="ast-sku">
            <Input
              id="ast-sku"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              placeholder="可选，用于分组"
            />
          </Field>
          <Field label="类型" htmlFor="ast-kind">
            <Select
              id="ast-kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as 'image' | 'video' | 'file')}
            >
              <option value="image">图片</option>
              <option value="video">视频</option>
              <option value="file">文件</option>
            </Select>
          </Field>
        </form>
      </Drawer>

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
                <span className={styles.detailValue}>{formatWhen(fileSelected.createdAt)}</span>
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
      </Drawer>

      {mediaPreview?.kind === 'image' ? (
        <JobOutputLightbox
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
      />
    </Page>
  )
}
