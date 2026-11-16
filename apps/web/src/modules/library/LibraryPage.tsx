import { useMemo, useState } from 'react'
import {
  displayCompactThumbUrl,
  displayFullUrl,
  type LibraryGarmentDetail,
  type LibraryGarmentSummary,
  type LibraryModelDetail,
  type LibraryModelSummary,
  type LibrarySceneDetail,
  type LibrarySceneSummary,
} from '@vertexidea/shared'
import {
  Button,
  Chip,
  Dialog,
  ModalConfirm,
  Page,
  Plus,
  Refresh,
  SearchField,
  Toolbar,
  ToolbarCount,
  ToolbarRule,
  Trash,
  cx,
} from '@vertexidea/ui'
import {
  deleteLibraryGarment,
  deleteLibraryModel,
  deleteLibraryScene,
  fetchLibraryGarment,
  fetchLibraryModel,
  fetchLibraryScene,
} from '../../api/library'
import {
  CATALOG_WALL_ASPECT,
  MediaWall,
  mediaWallAct,
} from '../../components/MediaWall'
import { MediaWallSkeleton } from '../../components/MediaWallSkeleton'
import type { ModulePageProps } from '../../registry'
import {
  ImageLightbox,
  type ImagePreview,
} from '../../components/ImageLightbox'
import { GarmentEditorDialog } from './GarmentEditorDialog'
import { LibraryCategoryDialog } from './LibraryCategoryDialog'
import { ModelEditorDialog } from './ModelEditorDialog'
import { SceneEditorDialog } from './SceneEditorDialog'
import styles from './library.module.css'
import {
  useLibraryCatalog,
  type CategoryFilter,
  type LibraryTab,
} from './useLibraryCatalog'
import {
  garmentWallItems,
  modelWallItems,
  sceneWallItems,
} from './wall-items'

const TABS: { id: LibraryTab; label: string }[] = [
  { id: 'models', label: '模特' },
  { id: 'garments', label: '服装' },
  { id: 'scenes', label: '场景' },
]

/** Ordinary detail hero uses thumb; lightbox uses original. */
type DetailPreview = { thumb: string; full: string }

function toDetailPreview(row: {
  thumbUrl?: string | null
  imageUrl?: string | null
}): DetailPreview | null {
  const thumb = displayCompactThumbUrl({ thumbUrl: row.thumbUrl })
  const full = displayFullUrl({
    imageUrl: row.imageUrl,
    thumbUrl: row.thumbUrl,
  })
  if (!thumb && !full) return null
  return { thumb: thumb ?? '', full: full || thumb! }
}

function coverDetailPreview(row: {
  coverUrl?: string | null
  coverFullUrl?: string | null
}): DetailPreview | null {
  const thumb = displayCompactThumbUrl({ coverUrl: row.coverUrl })
  const full = displayFullUrl({
    coverFullUrl: row.coverFullUrl,
    coverUrl: row.coverUrl,
  })
  if (!thumb && !full) return null
  return { thumb: thumb ?? '', full: full || thumb! }
}

function coverLightboxUrl(row: {
  coverUrl?: string | null
  coverFullUrl?: string | null
}): string {
  return (
    displayFullUrl({
      coverFullUrl: row.coverFullUrl,
      coverUrl: row.coverUrl,
    }) ?? ''
  )
}

export default function LibraryPage(_props: ModulePageProps) {
  const [tab, setTab] = useState<LibraryTab>('models')
  const [q, setQ] = useState('')
  const [readyOnly, setReadyOnly] = useState(false)
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all')
  const {
    models,
    garments,
    scenes,
    categories,
    loading,
    error,
    setError,
    reload,
    requireToken,
    onError,
    token,
    kind,
  } = useLibraryCatalog(tab, q, readyOnly, categoryFilter)

  const [editorOpen, setEditorOpen] = useState(false)
  const [categoryManageOpen, setCategoryManageOpen] = useState(false)
  const [editingModel, setEditingModel] = useState<LibraryModelDetail | null>(
    null,
  )
  const [editingGarment, setEditingGarment] =
    useState<LibraryGarmentDetail | null>(null)
  const [editingScene, setEditingScene] = useState<LibrarySceneDetail | null>(
    null,
  )
  const [detailModel, setDetailModel] = useState<LibraryModelDetail | null>(
    null,
  )
  const [detailGarment, setDetailGarment] =
    useState<LibraryGarmentDetail | null>(null)
  const [detailScene, setDetailScene] = useState<LibrarySceneDetail | null>(
    null,
  )
  const [slotPreview, setSlotPreview] = useState<DetailPreview | null>(null)
  const [imagePreview, setImagePreview] = useState<ImagePreview | null>(null)
  const [pendingDelete, setPendingDelete] = useState<
    | { kind: 'model'; id: string; name: string }
    | { kind: 'garment'; id: string; name: string }
    | { kind: 'scene'; id: string; name: string }
    | null
  >(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  function openCoverPreview(url: string | null | undefined, alt: string) {
    const src = url?.trim() || ''
    if (!src) return
    setImagePreview({ url: src, alt })
  }

  function clearDetails() {
    setDetailModel(null)
    setDetailGarment(null)
    setDetailScene(null)
  }

  async function openModel(item: LibraryModelSummary) {
    try {
      const token = requireToken()
      const detail = await fetchLibraryModel(token, item.id)
      setDetailModel(detail)
      const identity = detail.slots.find((s) => s.role === 'identity')
      setSlotPreview(
        (identity ? toDetailPreview(identity) : null) ??
          coverDetailPreview(detail),
      )
      setDetailGarment(null)
      setDetailScene(null)
    } catch (err) {
      setError(onError(err))
    }
  }

  async function openGarment(item: LibraryGarmentSummary) {
    try {
      const token = requireToken()
      const detail = await fetchLibraryGarment(token, item.id)
      setDetailGarment(detail)
      const primary = detail.media.find((m) => m.role === 'primary')
      setSlotPreview(
        (primary ? toDetailPreview(primary) : null) ??
          coverDetailPreview(detail),
      )
      setDetailModel(null)
      setDetailScene(null)
    } catch (err) {
      setError(onError(err))
    }
  }

  async function openScene(item: LibrarySceneSummary) {
    try {
      const token = requireToken()
      const detail = await fetchLibraryScene(token, item.id)
      setDetailScene(detail)
      const primary = detail.media.find((m) => m.role === 'primary')
      setSlotPreview(
        (primary ? toDetailPreview(primary) : null) ??
          coverDetailPreview(detail),
      )
      setDetailModel(null)
      setDetailGarment(null)
    } catch (err) {
      setError(onError(err))
    }
  }

  async function editModel(item: LibraryModelSummary) {
    try {
      const token = requireToken()
      const detail = await fetchLibraryModel(token, item.id)
      setEditingModel(detail)
      setEditingGarment(null)
      setEditingScene(null)
      setEditorOpen(true)
    } catch (err) {
      setError(onError(err))
    }
  }

  async function editGarment(item: LibraryGarmentSummary) {
    try {
      const token = requireToken()
      const detail = await fetchLibraryGarment(token, item.id)
      setEditingGarment(detail)
      setEditingModel(null)
      setEditingScene(null)
      setEditorOpen(true)
    } catch (err) {
      setError(onError(err))
    }
  }

  async function editScene(item: LibrarySceneSummary) {
    try {
      const token = requireToken()
      const detail = await fetchLibraryScene(token, item.id)
      setEditingScene(detail)
      setEditingModel(null)
      setEditingGarment(null)
      setEditorOpen(true)
    } catch (err) {
      setError(onError(err))
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleteBusy(true)
    try {
      const token = requireToken()
      if (pendingDelete.kind === 'model') {
        await deleteLibraryModel(token, pendingDelete.id, crypto.randomUUID())
        if (detailModel?.id === pendingDelete.id) setDetailModel(null)
      } else if (pendingDelete.kind === 'garment') {
        await deleteLibraryGarment(
          token,
          pendingDelete.id,
          crypto.randomUUID(),
        )
        if (detailGarment?.id === pendingDelete.id) setDetailGarment(null)
      } else {
        await deleteLibraryScene(token, pendingDelete.id, crypto.randomUUID())
        if (detailScene?.id === pendingDelete.id) setDetailScene(null)
      }
      setPendingDelete(null)
      await reload()
    } catch (err) {
      setError(onError(err))
    } finally {
      setDeleteBusy(false)
    }
  }

  const items =
    tab === 'models' ? models : tab === 'garments' ? garments : scenes
  const wallItems = useMemo(() => {
    if (tab === 'models') return modelWallItems(models)
    if (tab === 'garments') return garmentWallItems(garments)
    return sceneWallItems(scenes)
  }, [tab, models, garments, scenes])
  const wallAriaLabel =
    tab === 'models' ? '模特墙' : tab === 'garments' ? '服装墙' : '场景墙'
  const emptyTitle =
    tab === 'models'
      ? '暂无模特'
      : tab === 'garments'
        ? '暂无服装'
        : '暂无场景'
  const emptyHint =
    tab === 'models'
      ? '上传 1 张模特参考图，填写名称即可供生图 / 视频换鞋引用'
      : '上传 1–3 张多角度参考图，填写名称即可供生图引用'
  const createLabel =
    tab === 'models' ? '新建模特' : tab === 'garments' ? '登记服装' : '登记场景'
  const searchPlaceholder =
    tab === 'models'
      ? '搜索模特名称'
      : tab === 'garments'
        ? '搜索服装名称'
        : '搜索场景名称'

  return (
    <Page>
      <div className={styles.scope}>
        <header className={styles.head}>
          <div className={styles.headMain}>
            <h1 className={styles.headTitle}>资产库</h1>
            <p className={styles.headSub}>
              模特、服装与场景多角度参考 · 供生图引用
            </p>
            <div className={styles.kindTabs} role="tablist">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  className={cx(
                    styles.kindTab,
                    tab === t.id && styles.kindTabOn,
                  )}
                  onClick={() => {
                    setTab(t.id)
                    setCategoryFilter('all')
                    clearDetails()
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <div className={styles.actions}>
            <Button
              onClick={() => {
                setEditingModel(null)
                setEditingGarment(null)
                setEditingScene(null)
                setEditorOpen(true)
              }}
            >
              <Plus size={16} />
              {createLabel}
            </Button>
          </div>
        </header>

        <Toolbar
          variant="rail"
          start={
            <>
              <div className={styles.search}>
                <SearchField
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={searchPlaceholder}
                  aria-label="搜索"
                  onClear={() => setQ('')}
                />
              </div>
              <ToolbarRule />
              <div className={styles.filters}>
                <Chip
                  active={readyOnly}
                  onClick={() => setReadyOnly((v) => !v)}
                >
                  仅可引用
                </Chip>
              </div>
              <ToolbarRule />
              <div className={styles.catChips} role="group" aria-label="分类筛选">
                <Chip
                  active={categoryFilter === 'all'}
                  onClick={() => setCategoryFilter('all')}
                >
                  全部
                </Chip>
                {categories.map((c) => (
                  <Chip
                    key={c.id}
                    active={categoryFilter === c.id}
                    onClick={() => setCategoryFilter(c.id)}
                  >
                    {c.name}
                  </Chip>
                ))}
                <Chip
                  active={categoryFilter === 'uncategorized'}
                  onClick={() => setCategoryFilter('uncategorized')}
                >
                  未分类
                </Chip>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    try {
                      requireToken()
                      setCategoryManageOpen(true)
                    } catch (err) {
                      setError(onError(err))
                    }
                  }}
                >
                  管理分类
                </Button>
              </div>
            </>
          }
          end={
            <>
              <ToolbarCount>{items.length}</ToolbarCount>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void reload()}
                aria-label="刷新"
              >
                <Refresh size={16} />
              </Button>
            </>
          }
        />

        {error ? <p className={styles.flash}>{error}</p> : null}

        {loading ? (
          <MediaWallSkeleton
            variant="grid"
            aspectRatio={CATALOG_WALL_ASPECT}
            aria-label={`正在载入${wallAriaLabel}`}
          />
        ) : items.length === 0 ? (
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>{emptyTitle}</p>
            <p>{emptyHint}</p>
          </div>
        ) : (
          <MediaWall
            variant="grid"
            aria-label={wallAriaLabel}
            items={wallItems}
            onItemClick={(item) => {
              if (tab === 'models') {
                const row = models.find((m) => m.id === item.id)
                if (row) void openModel(row)
                return
              }
              if (tab === 'garments') {
                const row = garments.find((g) => g.id === item.id)
                if (row) void openGarment(row)
                return
              }
              const row = scenes.find((s) => s.id === item.id)
              if (row) void openScene(row)
            }}
            renderActions={(item) => {
              if (tab === 'models') {
                const row = models.find((m) => m.id === item.id)
                if (!row) return null
                const cover = coverLightboxUrl(row)
                return (
                  <>
                    <button
                      type="button"
                      className={mediaWallAct.act}
                      onClick={() => void editModel(row)}
                    >
                      编辑
                    </button>
                    <button
                      type="button"
                      className={cx(mediaWallAct.act, mediaWallAct.ghost)}
                      aria-label="放大预览"
                      disabled={!cover}
                      onClick={() => openCoverPreview(cover, row.name)}
                    >
                      查看
                    </button>
                  </>
                )
              }
              if (tab === 'garments') {
                const row = garments.find((g) => g.id === item.id)
                if (!row) return null
                const cover = coverLightboxUrl(row)
                return (
                  <>
                    <button
                      type="button"
                      className={mediaWallAct.act}
                      onClick={() => void editGarment(row)}
                    >
                      编辑
                    </button>
                    <button
                      type="button"
                      className={cx(mediaWallAct.act, mediaWallAct.ghost)}
                      aria-label="放大预览"
                      disabled={!cover}
                      onClick={() => openCoverPreview(cover, row.name)}
                    >
                      查看
                    </button>
                  </>
                )
              }
              const row = scenes.find((s) => s.id === item.id)
              if (!row) return null
              const cover = coverLightboxUrl(row)
              return (
                <>
                  <button
                    type="button"
                    className={mediaWallAct.act}
                    onClick={() => void editScene(row)}
                  >
                    编辑
                  </button>
                  <button
                    type="button"
                    className={cx(mediaWallAct.act, mediaWallAct.ghost)}
                    aria-label="放大预览"
                    disabled={!cover}
                    onClick={() => openCoverPreview(cover, row.name)}
                  >
                    查看
                  </button>
                </>
              )
            }}
          />
        )}
      </div>

      <ModelEditorDialog
        open={editorOpen && tab === 'models'}
        token={token}
        editing={editingModel}
        onOpenChange={(open) => {
          setEditorOpen(open)
          if (!open) setEditingModel(null)
        }}
        onSaved={() => reload()}
        onFailed={(message) => setError(message)}
        onCategoriesChanged={() => {
          void reload()
        }}
      />

      <GarmentEditorDialog
        open={editorOpen && tab === 'garments'}
        token={token}
        editing={editingGarment}
        onOpenChange={(open) => {
          setEditorOpen(open)
          if (!open) setEditingGarment(null)
        }}
        onSaved={() => {
          void reload()
        }}
        onFailed={(message) => setError(message)}
        onCategoriesChanged={() => {
          void reload()
        }}
      />

      <SceneEditorDialog
        open={editorOpen && tab === 'scenes'}
        token={token}
        editing={editingScene}
        onOpenChange={(open) => {
          setEditorOpen(open)
          if (!open) setEditingScene(null)
        }}
        onSaved={() => {
          void reload()
        }}
        onFailed={(message) => setError(message)}
        onCategoriesChanged={() => {
          void reload()
        }}
      />

      <LibraryCategoryDialog
        open={categoryManageOpen}
        token={token}
        kind={kind}
        onOpenChange={setCategoryManageOpen}
        onChanged={() => {
          // Deleting the active chip would leave a dangling filter id.
          if (
            categoryFilter !== 'all' &&
            categoryFilter !== 'uncategorized'
          ) {
            setCategoryFilter('all')
          }
          void reload()
        }}
      />

      <Dialog
        open={!!detailModel}
        onClose={() => setDetailModel(null)}
        title={detailModel?.name ?? '模特'}
        size="lg"
        className={styles.detailDialog}
        footer={
          detailModel ? (
            <div className={styles.detailActions}>
              <Button
                variant="ghost"
                onClick={() =>
                  setPendingDelete({
                    kind: 'model',
                    id: detailModel.id,
                    name: detailModel.name,
                  })
                }
              >
                <Trash size={16} />
                删除
              </Button>
              <Button
                onClick={() => {
                  setEditingModel(detailModel)
                  setEditorOpen(true)
                }}
              >
                编辑
              </Button>
            </div>
          ) : null
        }
      >
        {detailModel ? (
          <div className={styles.detail}>
            {slotPreview ? (
              <button
                type="button"
                className={styles.detailHeroHit}
                aria-label="放大预览"
                onClick={() =>
                  openCoverPreview(slotPreview.full, detailModel.name)
                }
              >
                <img
                  src={slotPreview.thumb}
                  alt={detailModel.name}
                  className={styles.detailHero}
                />
              </button>
            ) : null}
            <div className={styles.detailMeta}>
              <span>
                {detailModel.categoryName?.trim() || '未分类'}
                {' · '}
                {detailModel.ready ? '可引用' : '缺图'}
              </span>
              {detailModel.notes?.trim() || null}
            </div>
            <div className={styles.slotChips}>
              {detailModel.slots
                .filter(
                  (s, i, all) =>
                    all.findIndex((x) => x.objectKey === s.objectKey) === i,
                )
                .map((s, i) => {
                  const preview = toDetailPreview(s)
                  return (
                    <Chip
                      key={s.id}
                      active={
                        !!preview &&
                        preview.thumb === (slotPreview?.thumb || '')
                      }
                      onClick={() => setSlotPreview(preview)}
                    >
                      图 {i + 1}
                    </Chip>
                  )
                })}
            </div>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={!!detailGarment}
        onClose={() => setDetailGarment(null)}
        title={detailGarment?.name ?? '服装'}
        size="lg"
        className={styles.detailDialog}
        footer={
          detailGarment ? (
            <div className={styles.detailActions}>
              <Button
                variant="ghost"
                onClick={() =>
                  setPendingDelete({
                    kind: 'garment',
                    id: detailGarment.id,
                    name: detailGarment.name,
                  })
                }
              >
                <Trash size={16} />
                删除
              </Button>
              <Button
                onClick={() => {
                  setEditingGarment(detailGarment)
                  setEditorOpen(true)
                }}
              >
                编辑
              </Button>
            </div>
          ) : null
        }
      >
        {detailGarment ? (
          <div className={styles.detail}>
            {slotPreview ? (
              <button
                type="button"
                className={styles.detailHeroHit}
                aria-label="放大预览"
                onClick={() =>
                  openCoverPreview(slotPreview.full, detailGarment.name)
                }
              >
                <img
                  src={slotPreview.thumb}
                  alt={detailGarment.name}
                  className={styles.detailHero}
                />
              </button>
            ) : null}
            <div className={styles.detailMeta}>
              <span>
                {detailGarment.categoryName?.trim() || '未分类'}
                {' · '}
                {detailGarment.ready ? '可引用' : '缺图'}
              </span>
              {detailGarment.notes?.trim() || null}
            </div>
            <div className={styles.slotChips}>
              {detailGarment.media.map((m, i) => {
                const preview = toDetailPreview(m)
                return (
                  <Chip
                    key={m.id}
                    active={
                      !!preview && preview.thumb === (slotPreview?.thumb || '')
                    }
                    onClick={() => setSlotPreview(preview)}
                  >
                    图 {i + 1}
                  </Chip>
                )
              })}
            </div>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={!!detailScene}
        onClose={() => setDetailScene(null)}
        title={detailScene?.name ?? '场景'}
        size="lg"
        className={styles.detailDialog}
        footer={
          detailScene ? (
            <div className={styles.detailActions}>
              <Button
                variant="ghost"
                onClick={() =>
                  setPendingDelete({
                    kind: 'scene',
                    id: detailScene.id,
                    name: detailScene.name,
                  })
                }
              >
                <Trash size={16} />
                删除
              </Button>
              <Button
                onClick={() => {
                  setEditingScene(detailScene)
                  setEditorOpen(true)
                }}
              >
                编辑
              </Button>
            </div>
          ) : null
        }
      >
        {detailScene ? (
          <div className={styles.detail}>
            {slotPreview ? (
              <button
                type="button"
                className={styles.detailHeroHit}
                aria-label="放大预览"
                onClick={() =>
                  openCoverPreview(slotPreview.full, detailScene.name)
                }
              >
                <img
                  src={slotPreview.thumb}
                  alt={detailScene.name}
                  className={styles.detailHero}
                />
              </button>
            ) : null}
            <div className={styles.detailMeta}>
              <span>
                {detailScene.categoryName?.trim() || '未分类'}
                {' · '}
                {detailScene.ready ? '可引用' : '缺图'}
              </span>
              {detailScene.notes?.trim() || null}
            </div>
            <div className={styles.slotChips}>
              {detailScene.media.map((m, i) => {
                const preview = toDetailPreview(m)
                return (
                  <Chip
                    key={m.id}
                    active={
                      !!preview && preview.thumb === (slotPreview?.thumb || '')
                    }
                    onClick={() => setSlotPreview(preview)}
                  >
                    图 {i + 1}
                  </Chip>
                )
              })}
            </div>
          </div>
        ) : null}
      </Dialog>

      <ModalConfirm
        open={!!pendingDelete}
        title="确认删除"
        description={
          pendingDelete
            ? `删除「${pendingDelete.name}」后不可恢复。`
            : undefined
        }
        confirmLabel="删除"
        danger
        busy={deleteBusy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => !deleteBusy && setPendingDelete(null)}
      />

      <ImageLightbox
        preview={imagePreview}
        onClose={() => setImagePreview(null)}
      />
    </Page>
  )
}
