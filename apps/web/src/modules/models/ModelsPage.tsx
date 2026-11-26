import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { displayCompactThumbUrl, type Template } from '@vertexidea/shared'
import {
  Badge,
  Button,
  Chip,
  Drawer,
  Eye,
  IconButton,
  ModalConfirm,
  Page,
  Plus,
  Refresh,
  SearchField,
  Sparkles,
  Toolbar,
  ToolbarCount,
  ToolbarRule,
  Trash,
  cx,
} from '@vertexidea/ui'
import { deleteImageSet } from '../../api/resources'
import {
  CATALOG_WALL_ASPECT,
  MediaWall,
  mediaWallAct,
} from '../../components/MediaWall'
import { MediaWallSkeleton } from '../../components/MediaWallSkeleton'
import { VideoLightbox } from '../../components/VideoLightbox'
import { useApiGuard } from '../../hooks/useApiGuard'
import type { ModulePageProps } from '../../registry'
import { ImageLightbox, type ImagePreview } from '../../components/ImageLightbox'
import { ProductSetDetail } from '../imagegen/products/ProductSetDetail'
import { CreateImageSetDialog } from './CreateImageSetDialog'
import { CreateVideoTemplateDialog } from './CreateVideoTemplateDialog'
import { DetailTemplateLibrary } from './DetailTemplateLibrary'
import { ImageSetDetail } from './ImageSetDetail'
import {
  PrivateLibraryManageDialog,
  type LibraryManageTab,
} from './PrivateLibraryManageDialog'
import styles from './models.module.css'
import {
  useModelsCatalog,
  type CatalogSetCard,
  type ModelsKind,
  type SetScope,
} from './useModelsCatalog'
import {
  VIDEO_CATEGORIES,
  videoCategoryLabel,
} from './videoCategories'
import {
  catalogSetWallItems,
  parseCatalogSetWallId,
  videoTemplateWallItems,
} from './wall-items'

const KIND_FILTERS: { id: ModelsKind; label: string }[] = [
  { id: 'image', label: '图片' },
  { id: 'video', label: '视频' },
  { id: 'detail', label: '详情图' },
]

const SCOPE_FILTERS: { id: SetScope; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'public', label: '系统' },
  { id: 'private', label: '我的' },
]

type ActiveSet =
  | { source: 'private'; id: string }
  | { source: 'public'; group: string; id: string }

type PendingDelete = { kind: 'set'; id: string; name: string }

function parseActiveSet(raw: string | null): ActiveSet | null {
  if (!raw) return null
  if (raw.startsWith('iset_')) return { source: 'private', id: raw }
  const i = raw.indexOf('/')
  if (i > 0 && i < raw.length - 1) {
    try {
      return {
        source: 'public',
        group: decodeURIComponent(raw.slice(0, i)),
        id: decodeURIComponent(raw.slice(i + 1)),
      }
    } catch {
      return null
    }
  }
  return { source: 'private', id: raw }
}

function setQueryValue(set: ActiveSet): string {
  if (set.source === 'private') return set.id
  return `${set.group}/${set.id}`
}

function parseScopeParam(raw: string | null): SetScope {
  if (raw === 'public') return 'public'
  if (raw === 'mine' || raw === 'private') return 'private'
  return 'all'
}

function scopeToParam(scope: SetScope): string | null {
  if (scope === 'public') return 'public'
  if (scope === 'private') return 'mine'
  return null
}

function videoCategoryOf(t: Template): string {
  return videoCategoryLabel(t.tags)
}

export default function ModelsPage(_props: ModulePageProps) {
  const { token, requireToken, onError } = useApiGuard()
  const [searchParams, setSearchParams] = useSearchParams()

  const [kindFilter, setKindFilter] = useState<ModelsKind>('image')
  const catalog = useModelsCatalog(kindFilter)
  const {
    sets,
    privateCards,
    privateFolders,
    setGroups,
    groupLabels,
    setScope,
    setSetScope,
    videos,
    q,
    setQ,
    tag,
    setTag,
    setGroup,
    setSetGroup,
    loading,
    error,
    setError,
    refresh,
    invalidateVideos,
    invalidateSets,
    onKindChange: onCatalogKindChange,
  } = catalog

  const [createVideoOpen, setCreateVideoOpen] = useState(false)
  const [createSetOpen, setCreateSetOpen] = useState(false)
  const [createDetailOpen, setCreateDetailOpen] = useState(false)
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [libraryTab, setLibraryTab] =
    useState<LibraryManageTab>('categories')
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [selected, setSelected] = useState<Template | null>(null)
  const [videoPreview, setVideoPreview] = useState<Template | null>(null)
  const [imagePreview, setImagePreview] = useState<ImagePreview | null>(null)
  const [activeSet, setActiveSet] = useState<ActiveSet | null>(() =>
    parseActiveSet(searchParams.get('set')),
  )
  const [detailTick, setDetailTick] = useState(0)

  // Sync scope + category chip + set from URL.
  useEffect(() => {
    const scope = parseScopeParam(searchParams.get('scope'))
    if (scope !== setScope) setSetScope(scope)
    const g = searchParams.get('group')
    if (g) {
      const byId = setGroups.find((x) => x.id === g)
      setSetGroup(byId?.name ?? g)
    } else {
      setSetGroup('')
    }
    setActiveSet(parseActiveSet(searchParams.get('set')))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, setGroups])

  const showSets = kindFilter === 'image'
  const showVideos = kindFilter === 'video'
  const showScopeFilters = showSets || showVideos
  const showSetFilters = kindFilter === 'image'
  const showVideoCategories = kindFilter === 'video'
  const isPrivateScope = showSets && setScope === 'private'

  const wallSets = useMemo(() => {
    if (!showSets) return [] as CatalogSetCard[]
    return sets
  }, [showSets, sets])

  const listCount = showVideos ? videos.length : wallSets.length
  const listEmpty = listCount === 0

  const chipDefaultGroupId = useMemo(() => {
    if (!setGroup) return undefined
    return setGroups.find((g) => g.name === setGroup)?.id
  }, [setGroup, setGroups])

  function writeParams(patch: {
    scope?: SetScope
    group?: string | null
    set?: ActiveSet | null
    clearSet?: boolean
  }) {
    const next = new URLSearchParams(searchParams)
    if (patch.scope !== undefined) {
      const p = scopeToParam(patch.scope)
      if (p) next.set('scope', p)
      else next.delete('scope')
      if (patch.scope !== 'private') next.delete('group')
    }
    if (patch.group !== undefined) {
      if (patch.group) next.set('group', patch.group)
      else next.delete('group')
    }
    if (patch.clearSet) next.delete('set')
    if (patch.set) next.set('set', setQueryValue(patch.set))
    setSearchParams(next, { replace: true })
  }

  function openLibrary(tab: LibraryManageTab = 'categories') {
    setLibraryTab(tab)
    setLibraryOpen(true)
  }

  function onCategoryChip(name: string) {
    setSetGroup(name)
    const id = setGroups.find((g) => g.name === name)?.id
    writeParams({
      group: name ? (id ?? name) : null,
      clearSet: true,
    })
  }

  const onVideoTemplateCreated = async (tpl: Template) => {
    setKindFilter('video')
    onCatalogKindChange('video')
    setSetScope('private')
    writeParams({ scope: 'private', clearSet: true })
    const cat = tpl.tags.find((tg) =>
      VIDEO_CATEGORIES.some((c) => c.id && c.id === tg),
    )
    setTag(cat ?? '')
    await invalidateVideos()
    setSelected(tpl)
  }

  const openVideo = (t: Template) => setSelected(t)

  const openVideoView = (t: Template) => {
    const url = t.previewVideoUrl?.trim()
    if (url) setVideoPreview(t)
    else setSelected(t)
  }

  const openSet = (card: CatalogSetCard) => {
    const next: ActiveSet =
      card.source === 'private'
        ? { source: 'private', id: card.id }
        : { source: 'public', group: card.group, id: card.id }
    setActiveSet(next)
    const params = new URLSearchParams(searchParams)
    params.set('set', setQueryValue(next))
    setSearchParams(params)
  }

  const closeSet = () => {
    setActiveSet(null)
    const params = new URLSearchParams(searchParams)
    params.delete('set')
    setSearchParams(params, { replace: true })
  }

  const requestDeleteSet = (card: CatalogSetCard) => {
    if (card.source !== 'private') return
    setPendingDelete({ kind: 'set', id: card.id, name: card.name })
  }

  const confirmDelete = async () => {
    if (!pendingDelete) return
    setDeleteBusy(true)
    try {
      const tok = requireToken()
      await deleteImageSet(tok, pendingDelete.id, crypto.randomUUID())
      setPendingDelete(null)
      await invalidateSets()
    } catch (err) {
      setError(onError(err))
      setPendingDelete(null)
    } finally {
      setDeleteBusy(false)
    }
  }

  const onKindChange = (id: ModelsKind) => {
    if (id !== kindFilter) {
      setActiveSet(null)
      setSearchParams({}, { replace: true })
    }
    setKindFilter(id)
    onCatalogKindChange(id)
  }

  const onScopeChip = (id: SetScope) => {
    setSetScope(id)
    setActiveSet(null)
    setSetGroup('')
    writeParams({ scope: id, group: null, clearSet: true })
  }

  const primaryCta =
    kindFilter === 'detail'
      ? ({
          label: '上传模板',
          onClick: () => {
            try {
              requireToken()
              setCreateDetailOpen(true)
            } catch (err) {
              setError(onError(err))
            }
          },
        } as const)
      : kindFilter === 'video'
        ? ({
            label: '新建模板',
            onClick: () => setCreateVideoOpen(true),
          } as const)
        : ({
            label: '上传套图',
            onClick: () => setCreateSetOpen(true),
          } as const)

  const emptyHint =
    kindFilter === 'image'
      ? setScope === 'public'
        ? '暂无系统套图目录'
        : setScope === 'private'
          ? setGroups.length === 0
            ? '还没有分类 — 打开库管理新建分类，再上传套图'
            : '该筛选下暂无套图 — 点击「上传套图」上传'
          : '暂无套图 — 可浏览系统模板，或到「我的」管理私有套图'
      : setScope === 'public'
        ? '暂无系统视频模板'
        : setScope === 'private'
          ? '还没有我的视频模板 — 点击「新建模板」'
          : '换个筛选，或新建一张视频模板'

  const showCategoryChips = showSetFilters && groupLabels.length > 0

  return (
    <Page data-nav-enter="fade-up" data-nav-exit="fade">
      <header className={styles.head}>
        <div className={styles.headMain}>
          <h1 className={styles.headTitle}>模板中心</h1>
          <div className={styles.kindTabs} role="tablist" aria-label="模板类型">
            {KIND_FILTERS.map((k) => (
              <button
                key={k.label}
                type="button"
                role="tab"
                aria-selected={kindFilter === k.id}
                className={`${styles.kindTab}${kindFilter === k.id ? ` ${styles.kindTabOn}` : ''}`}
                onClick={() => onKindChange(k.id)}
              >
                {k.label}
              </button>
            ))}
          </div>
        </div>
        <div className={styles.actions}>
          <IconButton
            icon={Refresh}
            aria-label="刷新"
            onClick={() => {
              if (kindFilter === 'detail') setDetailTick((tick) => tick + 1)
              else void refresh()
            }}
          />
          {isPrivateScope ? (
            <Button variant="ghost" onClick={() => openLibrary('categories')}>
              库管理
            </Button>
          ) : null}
          {primaryCta ? (
            <Button
              variant="primary"
              leadingIcon={<Plus size={14} />}
              onClick={primaryCta.onClick}
            >
              {primaryCta.label}
            </Button>
          ) : null}
        </div>
      </header>

      {activeSet?.source === 'private' ? (
        <ImageSetDetail
          setId={activeSet.id}
          onBack={closeSet}
          onChanged={() => void invalidateSets()}
          onDeleted={() => void invalidateSets()}
        />
      ) : activeSet?.source === 'public' ? (
        <ProductSetDetail
          group={activeSet.group}
          setId={activeSet.id}
          onBack={closeSet}
          aspectRatio="4 / 5"
        />
      ) : kindFilter === 'detail' ? (
        <DetailTemplateLibrary
          refreshToken={detailTick}
          uploadOpen={createDetailOpen}
          onUploadOpenChange={setCreateDetailOpen}
        />
      ) : (
        <>
          <Toolbar
            variant="rail"
            start={
              <>
                <div className={styles.search}>
                  <SearchField
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder={
                      kindFilter === 'image' ? '搜索套图…' : '搜索视频模板…'
                    }
                    aria-label="搜索模板"
                    onClear={() => setQ('')}
                  />
                </div>
                {showScopeFilters || showVideoCategories || showCategoryChips ? (
                  <ToolbarRule />
                ) : null}
                {showScopeFilters ? (
                  <div
                    className={styles.filters}
                    role="group"
                    aria-label={showVideos ? '视频来源' : '套图来源'}
                  >
                    {SCOPE_FILTERS.map((s) => (
                      <Chip
                        key={s.id}
                        active={setScope === s.id}
                        onClick={() => onScopeChip(s.id)}
                      >
                        {s.label}
                      </Chip>
                    ))}
                  </div>
                ) : null}
                {showCategoryChips ? <ToolbarRule /> : null}
                {showCategoryChips ? (
                  <div className={styles.filters} role="group" aria-label="套图类目">
                    <Chip
                      active={setGroup === ''}
                      onClick={() => onCategoryChip('')}
                    >
                      全部分类
                    </Chip>
                    {groupLabels.map((g) => (
                      <Chip
                        key={g}
                        active={setGroup === g}
                        onClick={() => onCategoryChip(g)}
                      >
                        {g}
                      </Chip>
                    ))}
                  </div>
                ) : null}
                {showVideoCategories ? (
                  <>
                    {showScopeFilters ? <ToolbarRule /> : null}
                    <div className={styles.filters} role="group" aria-label="视频分类">
                      {VIDEO_CATEGORIES.map((c) => (
                        <Chip
                          key={c.label}
                          active={tag === c.id}
                          onClick={() => setTag(c.id)}
                        >
                          {c.label}
                        </Chip>
                      ))}
                    </div>
                  </>
                ) : null}
              </>
            }
            end={<ToolbarCount>{listCount}</ToolbarCount>}
          />

          {error ? <p className={styles.errorText}>{error}</p> : null}

          {loading && listEmpty ? (
            <MediaWallSkeleton
              variant={showVideos ? 'masonry' : 'grid'}
              aspectRatio={CATALOG_WALL_ASPECT}
              aria-label="正在载入模板墙"
            />
          ) : listEmpty ? (
            <div className={styles.empty}>
              <p className={styles.emptyTitle}>
                {kindFilter === 'image'
                  ? '暂无套图'
                  : setScope === 'public'
                    ? '暂无系统模板'
                    : setScope === 'private'
                      ? '暂无我的模板'
                      : '暂无模板'}
              </p>
              <p>{emptyHint}</p>
              <div className={styles.emptyActions}>
                {primaryCta ? (
                  <Button variant="primary" onClick={primaryCta.onClick}>
                    {primaryCta.label}
                  </Button>
                ) : null}
              </div>
            </div>
          ) : showVideos ? (
            <MediaWall
              aria-label="视频模板"
              items={videoTemplateWallItems(videos, selected?.id)}
              onItemClick={(item) => {
                const tpl = videos.find((t) => t.id === item.id)
                if (tpl) openVideoView(tpl)
              }}
              renderActions={(item) => {
                const tpl = videos.find((t) => t.id === item.id)
                if (!tpl) return null
                return (
                  <>
                    <button
                      type="button"
                      className={mediaWallAct.act}
                      onClick={() => openVideo(tpl)}
                    >
                      使用
                    </button>
                    <button
                      type="button"
                      className={cx(mediaWallAct.act, mediaWallAct.ghost)}
                      aria-label="全屏播放"
                      onClick={() => openVideoView(tpl)}
                    >
                      查看
                    </button>
                  </>
                )
              }}
            />
          ) : (
            <MediaWall
              variant="grid"
              aria-label="套图模板"
              items={catalogSetWallItems(wallSets)}
              onItemClick={(item) => {
                const parsed = parseCatalogSetWallId(item.id)
                if (!parsed) return
                const set = wallSets.find(
                  (s) => s.source === parsed.source && s.id === parsed.id,
                )
                if (set) openSet(set)
              }}
              renderActions={(item) => {
                const parsed = parseCatalogSetWallId(item.id)
                if (!parsed) return null
                const set = wallSets.find(
                  (s) => s.source === parsed.source && s.id === parsed.id,
                )
                if (!set) return null
                const isMine = set.source === 'private'
                // List DTO only ships cover thumb — true original needs set detail.
                const cover =
                  displayCompactThumbUrl({ coverUrl: set.coverUrl }) ?? ''
                return (
                  <>
                    <button
                      type="button"
                      className={mediaWallAct.act}
                      onClick={() => openSet(set)}
                    >
                      <Sparkles size={13} />
                      打开
                    </button>
                    <button
                      type="button"
                      className={cx(mediaWallAct.act, mediaWallAct.ghost)}
                      aria-label="放大预览"
                      disabled={!cover}
                      onClick={() => {
                        if (!cover) return
                        setImagePreview({ url: cover, alt: set.name })
                      }}
                    >
                      <Eye size={14} />
                    </button>
                    {isMine ? (
                      <button
                        type="button"
                        className={cx(mediaWallAct.act, mediaWallAct.danger)}
                        aria-label={`删除套图 ${set.name}`}
                        onClick={() => requestDeleteSet(set)}
                      >
                        <Trash size={14} />
                      </button>
                    ) : null}
                  </>
                )
              }}
            />
          )}
        </>
      )}

      <CreateImageSetDialog
        open={createSetOpen}
        token={token ?? ''}
        groups={setGroups}
        defaultGroupId={chipDefaultGroupId}
        onOpenChange={setCreateSetOpen}
        onCreated={() => {
          void invalidateSets()
        }}
        onGroupsChanged={() => {
          void invalidateSets()
        }}
      />

      <PrivateLibraryManageDialog
        open={libraryOpen}
        token={token ?? ''}
        initialTab={libraryTab}
        folders={privateFolders}
        groups={setGroups}
        sets={privateCards}
        onOpenChange={setLibraryOpen}
        onChanged={() => {
          void invalidateSets()
        }}
        onOpenSet={(setId) => {
          openSet({
            source: 'private',
            id: setId,
            group: '',
            name: '',
            count: 0,
            coverUrl: null,
          })
        }}
        onCreateSet={() => setCreateSetOpen(true)}
      />

      <ModalConfirm
        open={Boolean(pendingDelete)}
        title="删除套图"
        description={
          pendingDelete
            ? `确认删除套图「${pendingDelete.name}」？此操作不可恢复。`
            : undefined
        }
        confirmLabel="删除"
        cancelLabel="取消"
        danger
        busy={deleteBusy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => !deleteBusy && setPendingDelete(null)}
      />

      <CreateVideoTemplateDialog
        open={createVideoOpen}
        token={token ?? ''}
        defaultCategory={tag}
        onOpenChange={setCreateVideoOpen}
        onCreated={(tpl) => void onVideoTemplateCreated(tpl)}
        onFailed={(message) => setError(message)}
      />

      <Drawer
        open={selected != null}
        title={selected?.title ?? '模板详情'}
        description={selected ? '视频' : undefined}
        onClose={() => setSelected(null)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setSelected(null)}>
              关闭
            </Button>
            <Button variant="primary" leadingIcon={<Sparkles size={14} />}>
              使用模板
            </Button>
          </>
        }
      >
        {selected ? (
          <div className={styles.detail}>
            <div className={`${styles.detailHero} ${styles.detailHeroVideo!}`}>
              {(() => {
                const thumb = displayCompactThumbUrl({ thumbUrl: selected.thumbUrl })
                return thumb ? (
                  <img src={thumb} alt="" />
                ) : (
                  <div className={styles.detailHeroFallback}>视频</div>
                )
              })()}
              <div className={styles.detailScrim}>
                <p className={styles.detailScrimTitle}>{selected.title}</p>
              </div>
            </div>
            <div className={styles.detailMeta}>
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>类型</span>
                <span className={styles.detailValue}>视频</span>
              </div>
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>分类</span>
                <span className={styles.detailValue}>
                  {videoCategoryOf(selected)}
                </span>
              </div>
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>绑定能力</span>
                <span className={styles.detailValue}>
                  {selected.moduleId}
                  {selected.featureId ? ` / ${selected.featureId}` : ''}
                </span>
              </div>
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>标签</span>
                <span className={styles.detailValue}>
                  {selected.tags.length ? (
                    <span className={styles.tagRow}>
                      {selected.tags.map((tg) => (
                        <Badge key={tg} tone="neutral">
                          {tg}
                        </Badge>
                      ))}
                    </span>
                  ) : (
                    '—'
                  )}
                </span>
              </div>
            </div>
          </div>
        ) : null}
      </Drawer>

      {videoPreview?.previewVideoUrl ? (
        <VideoLightbox
          url={videoPreview.previewVideoUrl}
          title={videoPreview.title}
          poster={displayCompactThumbUrl({ thumbUrl: videoPreview.thumbUrl })}
          label="模板视频预览"
          onClose={() => setVideoPreview(null)}
        />
      ) : null}

      <ImageLightbox
        preview={imagePreview}
        onClose={() => setImagePreview(null)}
      />
    </Page>
  )
}
