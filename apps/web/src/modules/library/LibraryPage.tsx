import { useState } from 'react'
import type {
  LibraryGarmentDetail,
  LibraryGarmentSummary,
  LibraryModelDetail,
  LibraryModelSummary,
  LibrarySceneDetail,
  LibrarySceneSummary,
} from '@vertexidea/shared'
import {
  Button,
  Chip,
  Drawer,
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
import { SignedMediaImg } from '../../components/SignedMediaImg'
import type { ModulePageProps } from '../../registry'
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

const TABS: { id: LibraryTab; label: string }[] = [
  { id: 'models', label: '模特' },
  { id: 'garments', label: '服装' },
  { id: 'scenes', label: '场景' },
]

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
  const [slotPreview, setSlotPreview] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<
    | { kind: 'model'; id: string; name: string }
    | { kind: 'garment'; id: string; name: string }
    | { kind: 'scene'; id: string; name: string }
    | null
  >(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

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
      setSlotPreview(
        detail.slots.find((s) => s.role === 'identity')?.imageUrl ||
          detail.coverUrl,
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
      setSlotPreview(
        detail.media.find((m) => m.role === 'primary')?.imageUrl ||
          detail.coverUrl,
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
      setSlotPreview(
        detail.media.find((m) => m.role === 'primary')?.imageUrl ||
          detail.coverUrl,
      )
      setDetailModel(null)
      setDetailGarment(null)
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
  const emptyTitle =
    tab === 'models'
      ? '暂无模特'
      : tab === 'garments'
        ? '暂无服装'
        : '暂无场景'
  const emptyHint = '上传 1–3 张多角度参考图，填写名称即可供生图引用'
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
          <div className={styles.state}>加载中…</div>
        ) : items.length === 0 ? (
          <div className={styles.empty}>
            <p className={styles.emptyTitle}>{emptyTitle}</p>
            <p>{emptyHint}</p>
          </div>
        ) : tab === 'models' ? (
          <div className={styles.wall} aria-label="模特墙">
            {models.map((m) => (
              <button
                key={m.id}
                type="button"
                className={styles.card}
                onClick={() => void openModel(m)}
              >
                <SignedMediaImg
                  src={m.coverUrl}
                  alt={m.name}
                  className={styles.media}
                  fallback={
                    <div className={styles.mediaFallback}>无封面</div>
                  }
                />
                <span
                  className={cx(styles.badge, !m.ready && styles.badgeWarn)}
                >
                  {m.ready ? '可引用' : '缺图'}
                </span>
                <span className={styles.scrim}>
                  <span className={styles.scrimTitle}>{m.name}</span>
                  <span className={styles.scrimMeta}>
                    {m.notes?.trim() || (m.ready ? '可引用' : '缺图')}
                  </span>
                </span>
              </button>
            ))}
          </div>
        ) : tab === 'garments' ? (
          <div className={styles.wall} aria-label="服装墙">
            {garments.map((g) => (
              <button
                key={g.id}
                type="button"
                className={styles.card}
                onClick={() => void openGarment(g)}
              >
                <SignedMediaImg
                  src={g.coverUrl}
                  alt={g.name}
                  className={styles.media}
                  fallback={
                    <div className={styles.mediaFallback}>无封面</div>
                  }
                />
                <span
                  className={cx(styles.badge, !g.ready && styles.badgeWarn)}
                >
                  {g.ready ? '可引用' : '缺图'}
                </span>
                <span className={styles.scrim}>
                  <span className={styles.scrimTitle}>{g.name}</span>
                  <span className={styles.scrimMeta}>
                    {g.notes?.trim() || (g.ready ? '可引用' : '缺图')}
                  </span>
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className={styles.wall} aria-label="场景墙">
            {scenes.map((s) => (
              <button
                key={s.id}
                type="button"
                className={styles.card}
                onClick={() => void openScene(s)}
              >
                <SignedMediaImg
                  src={s.coverUrl}
                  alt={s.name}
                  className={styles.media}
                  fallback={
                    <div className={styles.mediaFallback}>无封面</div>
                  }
                />
                <span
                  className={cx(styles.badge, !s.ready && styles.badgeWarn)}
                >
                  {s.ready ? '可引用' : '缺图'}
                </span>
                <span className={styles.scrim}>
                  <span className={styles.scrimTitle}>{s.name}</span>
                  <span className={styles.scrimMeta}>
                    {s.notes?.trim() || (s.ready ? '可引用' : '缺图')}
                  </span>
                </span>
              </button>
            ))}
          </div>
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
        onSaved={() => {
          void reload()
        }}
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

      <Drawer
        open={!!detailModel}
        onClose={() => setDetailModel(null)}
        title={detailModel?.name ?? '模特'}
      >
        {detailModel ? (
          <div className={styles.detail}>
            {slotPreview ? (
              <img
                src={slotPreview}
                alt={detailModel.name}
                className={styles.detailHero}
              />
            ) : null}
            <div className={styles.detailMeta}>
              <strong>{detailModel.name}</strong>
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
                .map((s, i) => (
                  <Chip
                    key={s.id}
                    active={
                      (s.imageUrl || s.thumbUrl || '') === (slotPreview || '')
                    }
                    onClick={() =>
                      setSlotPreview(s.imageUrl || s.thumbUrl || null)
                    }
                  >
                    图 {i + 1}
                  </Chip>
                ))}
            </div>
            <div className={styles.detailActions}>
              <Button
                onClick={() => {
                  setEditingModel(detailModel)
                  setEditorOpen(true)
                }}
              >
                编辑
              </Button>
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
            </div>
          </div>
        ) : null}
      </Drawer>

      <Drawer
        open={!!detailGarment}
        onClose={() => setDetailGarment(null)}
        title={detailGarment?.name ?? '服装'}
      >
        {detailGarment ? (
          <div className={styles.detail}>
            {slotPreview ? (
              <img
                src={slotPreview}
                alt={detailGarment.name}
                className={styles.detailHero}
              />
            ) : null}
            <div className={styles.detailMeta}>
              <strong>{detailGarment.name}</strong>
              <span>
                {detailGarment.categoryName?.trim() || '未分类'}
                {' · '}
                {detailGarment.ready ? '可引用' : '缺图'}
              </span>
              {detailGarment.notes?.trim() || null}
            </div>
            <div className={styles.slotChips}>
              {detailGarment.media.map((m, i) => (
                <Chip
                  key={m.id}
                  active={
                    (m.imageUrl || m.thumbUrl || '') === (slotPreview || '')
                  }
                  onClick={() =>
                    setSlotPreview(m.imageUrl || m.thumbUrl || null)
                  }
                >
                  图 {i + 1}
                </Chip>
              ))}
            </div>
            <div className={styles.detailActions}>
              <Button
                onClick={() => {
                  setEditingGarment(detailGarment)
                  setEditorOpen(true)
                }}
              >
                编辑
              </Button>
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
            </div>
          </div>
        ) : null}
      </Drawer>

      <Drawer
        open={!!detailScene}
        onClose={() => setDetailScene(null)}
        title={detailScene?.name ?? '场景'}
      >
        {detailScene ? (
          <div className={styles.detail}>
            {slotPreview ? (
              <img
                src={slotPreview}
                alt={detailScene.name}
                className={styles.detailHero}
              />
            ) : null}
            <div className={styles.detailMeta}>
              <strong>{detailScene.name}</strong>
              <span>
                {detailScene.categoryName?.trim() || '未分类'}
                {' · '}
                {detailScene.ready ? '可引用' : '缺图'}
              </span>
              {detailScene.notes?.trim() || null}
            </div>
            <div className={styles.slotChips}>
              {detailScene.media.map((m, i) => (
                <Chip
                  key={m.id}
                  active={
                    (m.imageUrl || m.thumbUrl || '') === (slotPreview || '')
                  }
                  onClick={() =>
                    setSlotPreview(m.imageUrl || m.thumbUrl || null)
                  }
                >
                  图 {i + 1}
                </Chip>
              ))}
            </div>
            <div className={styles.detailActions}>
              <Button
                onClick={() => {
                  setEditingScene(detailScene)
                  setEditorOpen(true)
                }}
              >
                编辑
              </Button>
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
            </div>
          </div>
        ) : null}
      </Drawer>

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
    </Page>
  )
}
