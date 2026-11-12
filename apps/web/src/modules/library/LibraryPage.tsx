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
import { ModelEditorDialog } from './ModelEditorDialog'
import { SceneEditorDialog } from './SceneEditorDialog'
import styles from './library.module.css'
import {
  useLibraryCatalog,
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
  const {
    models,
    garments,
    scenes,
    loading,
    error,
    setError,
    reload,
    requireToken,
    onError,
    token,
  } = useLibraryCatalog(tab, q, readyOnly)

  const [editorOpen, setEditorOpen] = useState(false)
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
      ? '暂无模特成套'
      : tab === 'garments'
        ? '暂无服装参考'
        : '暂无场景参考'
  const emptyHint =
    tab === 'models'
      ? '创建身份图 + 全身图成套，供生图引用'
      : tab === 'garments'
        ? '登记主图与可选细节图，裙摆说明可写进提示词'
        : '登记主图与可选补充图，供生图场景引用'
  const createLabel =
    tab === 'models' ? '新建模特' : tab === 'garments' ? '登记服装' : '登记场景'
  const searchPlaceholder =
    tab === 'models'
      ? '搜索名称 / 编号'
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
              模特成套、服装与场景参考 · 供生图引用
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
                  {m.code || (m.ready ? '成套' : '未齐套')}
                </span>
                <span className={styles.scrim}>
                  <span className={styles.scrimTitle}>{m.name}</span>
                  <span className={styles.scrimMeta}>
                    {[m.vibe, m.hair].filter(Boolean).join(' · ') ||
                      (m.ready ? '可引用' : '缺身份/全身')}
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
                  {g.ready ? g.color || '服装' : '缺主图'}
                </span>
                <span className={styles.scrim}>
                  <span className={styles.scrimTitle}>{g.name}</span>
                  <span className={styles.scrimMeta}>
                    {[g.style, g.hemNote].filter(Boolean).join(' · ') ||
                      (g.ready ? '可引用' : '需主图')}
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
                  {s.ready ? '场景' : '缺主图'}
                </span>
                <span className={styles.scrim}>
                  <span className={styles.scrimTitle}>{s.name}</span>
                  <span className={styles.scrimMeta}>
                    {s.notes?.trim() || (s.ready ? '可引用' : '需主图')}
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
              <strong>
                {detailModel.code ? `${detailModel.code} · ` : ''}
                {detailModel.name}
              </strong>
              <span>
                {detailModel.ready ? '可引用（身份+全身）' : '未齐套'}
              </span>
              {[detailModel.vibe, detailModel.hair, detailModel.suitable]
                .filter(Boolean)
                .join(' · ')}
            </div>
            <div className={styles.slotChips}>
              {detailModel.slots.map((s) => (
                <Chip
                  key={s.id}
                  active={
                    (s.imageUrl || s.thumbUrl || '') === (slotPreview || '')
                  }
                  onClick={() =>
                    setSlotPreview(s.imageUrl || s.thumbUrl || null)
                  }
                >
                  {s.role}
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
                {detailGarment.ready ? '可引用' : '缺主图'}
                {detailGarment.color ? ` · ${detailGarment.color}` : ''}
              </span>
              {[detailGarment.style, detailGarment.hemNote]
                .filter(Boolean)
                .join(' · ')}
            </div>
            <div className={styles.slotChips}>
              {detailGarment.media.map((m) => (
                <Chip
                  key={m.id}
                  active={
                    (m.imageUrl || m.thumbUrl || '') === (slotPreview || '')
                  }
                  onClick={() =>
                    setSlotPreview(m.imageUrl || m.thumbUrl || null)
                  }
                >
                  {m.role}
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
              <span>{detailScene.ready ? '可引用' : '缺主图'}</span>
              {detailScene.notes?.trim() || null}
            </div>
            <div className={styles.slotChips}>
              {detailScene.media.map((m) => (
                <Chip
                  key={m.id}
                  active={
                    (m.imageUrl || m.thumbUrl || '') === (slotPreview || '')
                  }
                  onClick={() =>
                    setSlotPreview(m.imageUrl || m.thumbUrl || null)
                  }
                >
                  {m.role}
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
