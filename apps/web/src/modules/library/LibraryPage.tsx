import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import {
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
  deleteLibraryModel,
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
  const [imagePreview, setImagePreview] = useState<ImagePreview | null>(null)
  const [pendingDelete, setPendingDelete] = useState<{
    id: string
    name: string
    fromEditor: boolean
  } | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  function openCoverPreview(url: string | null | undefined, alt: string) {
    const src = url?.trim() || ''
    if (!src) return
    setImagePreview({ url: src, alt })
  }

  function requestDeleteModel(
    item: { id: string; name: string },
    fromEditor = false,
  ) {
    setPendingDelete({ id: item.id, name: item.name, fromEditor })
    if (fromEditor) setEditorOpen(false)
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
      await deleteLibraryModel(token, pendingDelete.id, crypto.randomUUID())
      if (editingModel?.id === pendingDelete.id) {
        setEditingModel(null)
        setEditorOpen(false)
      }
      setPendingDelete(null)
      await reload()
    } catch (err) {
      setError(onError(err))
    } finally {
      setDeleteBusy(false)
    }
  }

  function cancelDelete() {
    if (deleteBusy) return
    const reopen = pendingDelete?.fromEditor === true
    setPendingDelete(null)
    if (reopen) setEditorOpen(true)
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
    tab === 'models' ? '新建模特' : tab === 'garments' ? '新建服装' : '新建场景'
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
                    setImagePreview(null)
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
              const row =
                tab === 'models'
                  ? models.find((m) => m.id === item.id)
                  : tab === 'garments'
                    ? garments.find((g) => g.id === item.id)
                    : scenes.find((s) => s.id === item.id)
              if (row) openCoverPreview(coverLightboxUrl(row), row.name)
            }}
            renderActions={(item) => {
              if (tab === 'models') {
                const row = models.find((m) => m.id === item.id)
                if (!row) return null
                return (
                  <>
                    <button
                      type="button"
                      className={mediaWallAct.act}
                      onClick={() => void editModel(row)}
                    >
                      编辑
                    </button>
                    {row.deletable ? (
                      <button
                        type="button"
                        className={cx(mediaWallAct.act, mediaWallAct.danger)}
                        aria-label={`删除模特 ${row.name}`}
                        onClick={() => requestDeleteModel(row)}
                      >
                        <Trash size={14} />
                      </button>
                    ) : null}
                  </>
                )
              }
              if (tab === 'garments') {
                const row = garments.find((g) => g.id === item.id)
                if (!row) return null
                return (
                  <button
                    type="button"
                    className={mediaWallAct.act}
                    onClick={() => void editGarment(row)}
                  >
                    编辑
                  </button>
                )
              }
              const row = scenes.find((s) => s.id === item.id)
              if (!row) return null
              return (
                <button
                  type="button"
                  className={mediaWallAct.act}
                  onClick={() => void editScene(row)}
                >
                  编辑
                </button>
              )
            }}
          />
        )}
      </div>

      {/* Portal past shell page-transition `transform` (vi-fade-up forwards):
          shared Dialog/ModalConfirm use position:fixed without their own portal. */}
      {createPortal(
        <>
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
            onDelete={
              editingModel?.deletable
                ? () => requestDeleteModel(editingModel, true)
                : undefined
            }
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

          <ModalConfirm
            open={!!pendingDelete}
            title="确认删除"
            description={
              pendingDelete
                ? `删除「${pendingDelete.name}」后，图片文件会一起去掉，不能恢复。`
                : undefined
            }
            confirmLabel="删除"
            danger
            busy={deleteBusy}
            onConfirm={() => void confirmDelete()}
            onCancel={cancelDelete}
          />
        </>,
        document.body,
      )}

      <ImageLightbox
        preview={imagePreview}
        onClose={() => setImagePreview(null)}
      />
    </Page>
  )
}
