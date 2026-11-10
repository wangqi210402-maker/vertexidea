import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type MouseEvent,
} from 'react'
import { useSearchParams } from 'react-router-dom'
import type { ImageSetGroup, Template } from '@vertexidea/shared'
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
import { deleteImageSet, deleteImageSetGroup } from '../../api/resources'
import {
  MediaWall,
  mediaWallAct,
  wallAspectRatio,
} from '../../components/MediaWall'
import { VideoLightbox } from '../../components/VideoLightbox'
import { useApiGuard } from '../../hooks/useApiGuard'
import type { ModulePageProps } from '../../registry'
import { ProductSetDetail } from '../imagegen/products/ProductSetDetail'
import { CreateImageSetDialog } from './CreateImageSetDialog'
import { CreateImageSetGroupDialog } from './CreateImageSetGroupDialog'
import { CreateVideoTemplateDialog } from './CreateVideoTemplateDialog'
import { ImageSetDetail } from './ImageSetDetail'
import styles from './models.module.css'
import {
  useModelsCatalog,
  type CatalogSetCard,
  type ModelsKind,
  type PrivateFolderCard,
  type SetScope,
} from './useModelsCatalog'
import {
  VIDEO_CATEGORIES,
  videoCategoryLabel,
} from './videoCategories'

const KIND_FILTERS: { id: ModelsKind; label: string }[] = [
  { id: 'image', label: '图片' },
  { id: 'video', label: '视频' },
]

const SCOPE_FILTERS: { id: SetScope; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'public', label: '系统' },
  { id: 'private', label: '我的' },
]

type WallItem =
  | { type: 'set'; key: string; set: CatalogSetCard }
  | { type: 'folder'; key: string; folder: PrivateFolderCard }

type ActiveSet =
  | { source: 'private'; id: string }
  | { source: 'public'; group: string; id: string }

type PendingDelete =
  | { kind: 'folder'; id: string; name: string; setCount: number }
  | { kind: 'set'; id: string; name: string }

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
    setSetGroups,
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
  const [createGroupOpen, setCreateGroupOpen] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [selected, setSelected] = useState<Template | null>(null)
  const [videoPreview, setVideoPreview] = useState<Template | null>(null)
  const [activeSet, setActiveSet] = useState<ActiveSet | null>(() =>
    parseActiveSet(searchParams.get('set')),
  )
  const [mineGroupId, setMineGroupId] = useState<string | null>(
    () => searchParams.get('group'),
  )

  // Sync scope + group from URL on load / external nav.
  useEffect(() => {
    const scope = parseScopeParam(searchParams.get('scope'))
    if (scope !== setScope) setSetScope(scope)
    const g = searchParams.get('group')
    setMineGroupId(g)
    const setRaw = searchParams.get('set')
    setActiveSet(parseActiveSet(setRaw))
    // Only react to searchParams — catalog setters are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  const showSets = kindFilter === 'image'
  const showVideos = kindFilter === 'video'
  const showScopeFilters = showSets || showVideos
  const showSetFilters = kindFilter === 'image'
  const showVideoCategories = kindFilter === 'video'
  const mineFoldersView =
    showSets && setScope === 'private' && !mineGroupId && !activeSet
  const mineSetsView =
    showSets && setScope === 'private' && Boolean(mineGroupId) && !activeSet

  const activeMineGroup = useMemo(
    () => setGroups.find((g) => g.id === mineGroupId) ?? null,
    [setGroups, mineGroupId],
  )

  const mineSetsInGroup = useMemo(() => {
    if (!mineGroupId) return []
    const needle = q.trim().toLowerCase()
    return privateCards.filter((s) => {
      if (s.groupId !== mineGroupId) return false
      if (!needle) return true
      return (
        s.name.toLowerCase().includes(needle) ||
        s.group.toLowerCase().includes(needle)
      )
    })
  }, [privateCards, mineGroupId, q])

  const filteredFolders = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) return privateFolders
    return privateFolders.filter((f) => f.name.toLowerCase().includes(needle))
  }, [privateFolders, q])

  const wallItems = useMemo((): WallItem[] => {
    const items: WallItem[] = []
    if (!showSets) return items
    if (mineFoldersView) {
      for (const folder of filteredFolders) {
        items.push({
          type: 'folder',
          key: `folder:${folder.id}`,
          folder,
        })
      }
    } else if (mineSetsView) {
      for (const set of mineSetsInGroup) {
        items.push({
          type: 'set',
          key: `set:${set.id}`,
          set,
        })
      }
    } else {
      for (const set of sets) {
        items.push({
          type: 'set',
          key: `${set.source}:${set.group}/${set.id}`,
          set,
        })
      }
    }
    return items
  }, [
    showSets,
    mineFoldersView,
    mineSetsView,
    filteredFolders,
    mineSetsInGroup,
    sets,
  ])

  const listCount = showVideos ? videos.length : wallItems.length
  const listEmpty = listCount === 0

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

  const openFolder = (folder: PrivateFolderCard) => {
    setMineGroupId(folder.id)
    setActiveSet(null)
    writeParams({ scope: 'private', group: folder.id, clearSet: true })
  }

  const backToMineFolders = () => {
    setMineGroupId(null)
    setActiveSet(null)
    writeParams({ scope: 'private', group: null, clearSet: true })
  }

  const closeSet = () => {
    setActiveSet(null)
    const params = new URLSearchParams(searchParams)
    params.delete('set')
    setSearchParams(params, { replace: true })
  }

  const stop = (e: MouseEvent) => {
    e.stopPropagation()
  }

  const requestDeleteFolder = (folder: PrivateFolderCard) => {
    setPendingDelete({
      kind: 'folder',
      id: folder.id,
      name: folder.name,
      setCount: folder.setCount,
    })
  }

  const requestDeleteSet = (card: CatalogSetCard) => {
    if (card.source !== 'private') return
    setPendingDelete({ kind: 'set', id: card.id, name: card.name })
  }

  const folderBlocked =
    pendingDelete?.kind === 'folder' && pendingDelete.setCount > 0

  const confirmDelete = async () => {
    if (!pendingDelete) return
    if (folderBlocked) {
      setPendingDelete(null)
      return
    }
    setDeleteBusy(true)
    try {
      const tok = requireToken()
      if (pendingDelete.kind === 'folder') {
        await deleteImageSetGroup(tok, pendingDelete.id, crypto.randomUUID())
        setSetGroups((prev) => prev.filter((g) => g.id !== pendingDelete.id))
      } else {
        await deleteImageSet(tok, pendingDelete.id, crypto.randomUUID())
      }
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
      setMineGroupId(null)
      setSearchParams({}, { replace: true })
    }
    setKindFilter(id)
    onCatalogKindChange(id)
  }

  const onScopeChip = (id: SetScope) => {
    setSetScope(id)
    setMineGroupId(null)
    setActiveSet(null)
    setSetGroup('')
    writeParams({ scope: id, group: null, clearSet: true })
  }

  const primaryCta =
    kindFilter === 'video'
      ? ({
          label: '新建模板',
          onClick: () => setCreateVideoOpen(true),
        } as const)
      : mineFoldersView
        ? ({
            label: '新建分类',
            onClick: () => setCreateGroupOpen(true),
          } as const)
        : ({
            label: '新建套图',
            onClick: () => setCreateSetOpen(true),
          } as const)

  const emptyHint =
    kindFilter === 'image'
      ? mineFoldersView
        ? '还没有分类 — 先新建分类，再上传套图'
        : mineSetsView
          ? '该分类下暂无套图 — 点击「新建套图」上传'
          : setScope === 'public'
            ? '暂无系统套图目录'
            : '暂无套图 — 可浏览系统模板，或到「我的」管理私有套图'
      : setScope === 'public'
        ? '暂无系统视频模板'
        : setScope === 'private'
          ? '还没有我的视频模板 — 点击「新建模板」'
          : '换个筛选，或新建一张视频模板'

  const showCategoryChips =
    showSetFilters && setScope !== 'private' && groupLabels.length > 0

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
          <IconButton icon={Refresh} aria-label="刷新" onClick={() => void refresh()} />
          {mineFoldersView ? (
            <Button
              variant="ghost"
              leadingIcon={<Plus size={14} />}
              onClick={() => setCreateSetOpen(true)}
              disabled={setGroups.length === 0}
            >
              新建套图
            </Button>
          ) : null}
          <Button
            variant="primary"
            leadingIcon={<Plus size={14} />}
            onClick={primaryCta.onClick}
          >
            {primaryCta.label}
          </Button>
        </div>
      </header>

      {activeSet?.source === 'private' ? (
        <ImageSetDetail
          setId={activeSet.id}
          groups={setGroups}
          onBack={closeSet}
          onChanged={() => void invalidateSets()}
          onDeleted={() => void invalidateSets()}
        />
      ) : activeSet?.source === 'public' ? (
        <ProductSetDetail
          group={activeSet.group}
          setId={activeSet.id}
          onBack={closeSet}
        />
      ) : (
        <>
          {mineSetsView && activeMineGroup ? (
            <nav className={styles.mineCrumb} aria-label="面包屑">
              <button
                type="button"
                className={styles.mineCrumbBtn}
                onClick={backToMineFolders}
              >
                我的
              </button>
              <span className={styles.mineCrumbSep}>/</span>
              <span className={styles.mineCrumbCurrent}>
                {activeMineGroup.name}
              </span>
            </nav>
          ) : null}

          <Toolbar
            variant="rail"
            start={
              <>
                <div className={styles.search}>
                  <SearchField
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder={
                      kindFilter === 'image'
                        ? mineFoldersView
                          ? '搜索分类…'
                          : '搜索套图…'
                        : '搜索视频模板…'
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
                      onClick={() => setSetGroup('')}
                    >
                      全部分类
                    </Chip>
                    {groupLabels.map((g) => (
                      <Chip
                        key={g}
                        active={setGroup === g}
                        onClick={() => setSetGroup(g)}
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
            <p className={styles.stateBlock}>加载模板墙…</p>
          ) : listEmpty ? (
            <div className={styles.empty}>
              <p className={styles.emptyTitle}>
                {mineFoldersView
                  ? '暂无分类'
                  : kindFilter === 'image'
                    ? '暂无套图'
                    : setScope === 'public'
                      ? '暂无系统模板'
                      : setScope === 'private'
                        ? '暂无我的模板'
                        : '暂无模板'}
              </p>
              <p>{emptyHint}</p>
              <div className={styles.emptyActions}>
                <Button variant="primary" onClick={primaryCta.onClick}>
                  {primaryCta.label}
                </Button>
              </div>
            </div>
          ) : showVideos ? (
            <MediaWall
              aria-label="视频模板"
              items={videos.map((tpl) => ({
                id: tpl.id,
                title: tpl.title,
                thumbUrl: tpl.thumbUrl,
                previewVideoUrl: tpl.previewVideoUrl ?? null,
                mediaKind: 'video' as const,
                aspectRatio: wallAspectRatio(tpl.id),
                meta: `${tpl.origin === 'system' ? '系统' : '我的'} · ${videoCategoryOf(tpl)}`,
                selected: selected?.id === tpl.id,
              }))}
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
            <div className={styles.wall}>
              {wallItems.map((item, i) => {
                if (item.type === 'folder') {
                  const { folder } = item
                  return (
                    <article
                      key={item.key}
                      className={`${styles.card} ${styles.cardImage!}`}
                      style={
                        {
                          animationDelay: `${Math.min(i, 14) * 24}ms`,
                        } as CSSProperties
                      }
                    >
                      <button
                        type="button"
                        className={styles.hit}
                        onClick={() => openFolder(folder)}
                        aria-label={folder.name}
                      >
                        {folder.coverUrl ? (
                          <img
                            className={styles.media}
                            src={folder.coverUrl}
                            alt=""
                            loading="lazy"
                          />
                        ) : (
                          <span className={styles.mediaFallback}>分类</span>
                        )}
                        <span className={styles.scrim}>
                          <span className={styles.title}>{folder.name}</span>
                          <span className={`${styles.meta} ${styles.folderMeta}`}>
                            {folder.setCount} 套图
                          </span>
                        </span>
                      </button>
                      <div className={styles.hoverBar}>
                        <button
                          type="button"
                          className={styles.hoverBtn}
                          onClick={(e) => {
                            stop(e)
                            openFolder(folder)
                          }}
                        >
                          <Sparkles size={13} />
                          打开
                        </button>
                        <button
                          type="button"
                          className={`${styles.hoverBtn} ${styles.hoverIcon} ${styles.hoverDanger}`}
                          aria-label={`删除分类 ${folder.name}`}
                          onClick={(e) => {
                            stop(e)
                            requestDeleteFolder(folder)
                          }}
                        >
                          <Trash size={14} />
                        </button>
                      </div>
                    </article>
                  )
                }

                const { set } = item
                const isMine = set.source === 'private'
                return (
                  <article
                    key={item.key}
                    className={`${styles.card} ${styles.cardImage!}`}
                    style={
                      {
                        animationDelay: `${Math.min(i, 14) * 24}ms`,
                      } as CSSProperties
                    }
                  >
                    <button
                      type="button"
                      className={styles.hit}
                      onClick={() => openSet(set)}
                      aria-label={set.name}
                    >
                      {set.coverUrl ? (
                        <img
                          className={styles.media}
                          src={set.coverUrl}
                          alt=""
                          loading="lazy"
                        />
                      ) : (
                        <span className={styles.mediaFallback}>套图</span>
                      )}
                      <span className={styles.scrim}>
                        <span className={styles.title}>{set.name}</span>
                        <span className={styles.meta}>
                          {isMine ? '我的' : '系统'} · {set.group} · {set.count}{' '}
                          张
                        </span>
                      </span>
                    </button>
                    <div className={styles.hoverBar}>
                      <button
                        type="button"
                        className={styles.hoverBtn}
                        onClick={(e) => {
                          stop(e)
                          openSet(set)
                        }}
                      >
                        <Sparkles size={13} />
                        {isMine ? '管理' : '查看'}
                      </button>
                      <button
                        type="button"
                        className={`${styles.hoverBtn} ${styles.hoverIcon}`}
                        aria-label="查看详情"
                        onClick={(e) => {
                          stop(e)
                          openSet(set)
                        }}
                      >
                        <Eye size={14} />
                      </button>
                      {isMine ? (
                        <button
                          type="button"
                          className={`${styles.hoverBtn} ${styles.hoverIcon} ${styles.hoverDanger}`}
                          aria-label={`删除套图 ${set.name}`}
                          onClick={(e) => {
                            stop(e)
                            requestDeleteSet(set)
                          }}
                        >
                          <Trash size={14} />
                        </button>
                      ) : null}
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </>
      )}

      <CreateImageSetDialog
        open={createSetOpen}
        token={token ?? ''}
        groups={setGroups}
        defaultGroupId={mineGroupId ?? undefined}
        lockGroup={Boolean(mineGroupId)}
        onOpenChange={setCreateSetOpen}
        onCreated={() => {
          void invalidateSets()
        }}
      />

      <CreateImageSetGroupDialog
        open={createGroupOpen}
        token={token ?? ''}
        onOpenChange={setCreateGroupOpen}
        onCreated={(group: ImageSetGroup) => {
          setSetGroups((prev) =>
            prev.some((g) => g.id === group.id) ? prev : [...prev, group],
          )
          void invalidateSets()
        }}
      />

      <ModalConfirm
        open={Boolean(pendingDelete)}
        title={
          folderBlocked
            ? '无法删除分类'
            : pendingDelete?.kind === 'folder'
              ? '删除分类'
              : '删除套图'
        }
        description={
          folderBlocked && pendingDelete?.kind === 'folder'
            ? `分类「${pendingDelete.name}」下还有 ${pendingDelete.setCount} 套图，请先进入分类删除套图后再删分类。`
            : pendingDelete?.kind === 'folder'
              ? `确认删除分类「${pendingDelete.name}」？此操作不可恢复。`
              : pendingDelete
                ? `确认删除套图「${pendingDelete.name}」？此操作不可恢复。`
                : undefined
        }
        confirmLabel={folderBlocked ? '知道了' : '删除'}
        cancelLabel={folderBlocked ? undefined : '取消'}
        danger={!folderBlocked}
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
              {selected.thumbUrl ? (
                <img src={selected.thumbUrl} alt="" />
              ) : (
                <div className={styles.detailHeroFallback}>视频</div>
              )}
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
          poster={videoPreview.thumbUrl}
          label="模板视频预览"
          onClose={() => setVideoPreview(null)}
        />
      ) : null}
    </Page>
  )
}
