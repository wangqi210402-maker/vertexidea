import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { createPortal } from 'react-dom'
import {
  displayCompactThumbUrl,
  getVertexProduct,
  signedMediaPinKey,
  VERTEX_REPLACE_CODE,
  type ImageSetGroup,
} from '@vertexidea/shared'
import {
  Button,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Plus,
  SearchField,
  Select,
  Trash,
  Upload,
  X,
  cx,
} from '@vertexidea/ui'
import { SignedMediaImg } from '../../../components/SignedMediaImg'
import { fetchImageSetGroups } from '../../../api/resources'
import { getSessionToken } from '../../../auth/session'
import { useApiGuard } from '../../../hooks/useApiGuard'
import { UploadProductDialog } from '../../products/UploadProductDialog'
import { CreateImageSetDialog } from '../../models/CreateImageSetDialog'
import styles from '../imagegen.module.css'
import { BrandFolderGrid } from './BrandFolderGrid'
import { folderCategoryLabel } from './folder-grid'
import { useProductSetWorkspace } from './useProductSetWorkspace'
import type { ProductPick, ProductSetWorkGroup, ScenePick } from './types'
import {
  PRODUCT_SET_GROUP_TAB_LIMIT,
  sceneFolderItemCount,
  sceneFolderKey as folderKeyOfScene,
} from './types'

const VERTEX_REPLACE = getVertexProduct(VERTEX_REPLACE_CODE)!

type Props = {
  /** Leave product-set page → e.g. creative composer. */
  onBack: () => void
}

type GroupProps = {
  groupId: string
  productCategories: string[]
  sceneCategories: string[]
  selectedProductIds: string[]
  selectedSceneIds: string[]
  productCategory: string
  productQuery: string
  effectCategory: string
  effectQuery: string
  products: ProductPick[]
  scenes: ScenePick[]
  pending: boolean
  /** Left pane: products network in flight with no tiles yet. */
  productsLoading: boolean
  onProductCategory: (v: string) => void
  onProductQuery: (v: string) => void
  onEffectCategory: (v: string) => void
  onEffectQuery: (v: string) => void
  onToggleProduct: (id: string) => void
  onToggleScene: (id: string) => void
  onSelectProducts: (ids: string[], selected: boolean) => void
  onSelectScenes: (ids: string[], selected: boolean) => void
  onClearProducts: () => void
  onClearScenes: () => void
  onOpenUploadProduct: () => void
  onOpenUploadImageSet: () => void
  onRemoveProduct: (id: string) => void
  onRemoveScene: (id: string) => void
  onRemoveProducts: (ids: string[]) => void
  onRemoveScenes: (ids: string[]) => void
  onDownloadProductsByIds: (ids: string[]) => void
  onDownloadScenesByIds: (ids: string[]) => void
  onEnsureSceneFolder: (folderKey: string) => void
  sceneFolderLoading: boolean
}

function formatGroupNavLabel(
  index: number,
  prodN: number,
  sceneN: number,
): string {
  return `第 ${index + 1} 组 · 商品 ${prodN} · 效果图 ${sceneN}`
}

function formatGroupTabLabel(
  index: number,
  prodN: number,
  sceneN: number,
): string {
  return `第 ${index + 1} 组 ${prodN}/${sceneN}`
}

function pickCaption(
  title: string,
  meta: string | null | undefined,
  count = 1,
): string {
  const head = (meta?.trim() || title.split(/\s+/)[0] || title).slice(0, 24)
  return `${head} · ${Math.max(1, count)}`
}

function PickCard({
  id,
  title,
  thumbUrl,
  objectKey,
  meta,
  count = 1,
  selected,
  variant,
  actionsDisabled,
  onToggle,
  onDownload,
  onRemove,
}: {
  id: string
  title: string
  thumbUrl: string
  objectKey?: string | null
  meta?: string | null
  count?: number
  selected: boolean
  /** Product tiles are square; effect refs are slightly taller (shore 图片生成 parity). */
  variant?: 'product' | 'effect'
  actionsDisabled?: boolean
  onToggle: () => void
  onDownload?: () => void
  onRemove?: () => void
}) {
  const caption = pickCaption(title, meta, count)
  const showActions = Boolean(onDownload || onRemove)
  return (
    <button
      key={id}
      type="button"
      className={cx(
        styles.psPickCard,
        variant === 'effect' && styles.psPickCardFx,
        selected && styles.psPickOn,
        showActions && styles.psFolderActionsOn,
      )}
      onClick={onToggle}
      aria-pressed={selected}
      aria-label={
        variant === 'product' && count > 1
          ? `${title}（${count}图）`
          : title
      }
      title={
        variant === 'product' && count > 1
          ? `${meta || title}（${count}图）`
          : undefined
      }
    >
      <span className={styles.psPickMedia}>
        <SignedMediaImg
          objectKey={signedMediaPinKey(objectKey)}
          src={thumbUrl}
          alt=""
          loading="lazy"
        />
        <span
          className={cx(styles.psPickTick, selected && styles.psPickTickOn)}
          aria-hidden
        >
          <Check size={11} strokeWidth={2.5} />
        </span>
        {showActions ? (
          <div
            className={styles.psFolderActions}
            onClick={(e) => e.stopPropagation()}
          >
            {onDownload ? (
              <button
                type="button"
                className={styles.psFolderActionBtn}
                aria-label={`下载 ${title}`}
                disabled={actionsDisabled}
                onClick={(e) => {
                  e.stopPropagation()
                  onDownload()
                }}
              >
                <Download size={14} />
              </button>
            ) : null}
            {onRemove ? (
              <button
                type="button"
                className={styles.psFolderActionBtn}
                aria-label={`删除 ${title}`}
                disabled={actionsDisabled}
                onClick={(e) => {
                  e.stopPropagation()
                  onRemove()
                }}
              >
                <Trash size={14} />
              </button>
            ) : null}
          </div>
        ) : null}
        <span className={styles.psPickCap}>{caption}</span>
      </span>
    </button>
  )
}

function ProductSetGroupBlock({
  groupId,
  productCategories,
  sceneCategories,
  selectedProductIds,
  selectedSceneIds,
  productCategory,
  productQuery,
  effectCategory,
  effectQuery,
  products,
  scenes,
  pending,
  onProductCategory,
  onProductQuery,
  onEffectCategory,
  onEffectQuery,
  onToggleProduct,
  onToggleScene,
  onSelectProducts,
  onSelectScenes,
  onClearProducts,
  onClearScenes,
  onOpenUploadProduct,
  onOpenUploadImageSet,
  onRemoveProduct,
  onRemoveScene,
  onRemoveProducts,
  onRemoveScenes,
  onDownloadProductsByIds,
  onDownloadScenesByIds,
  onEnsureSceneFolder,
  sceneFolderLoading,
  productsLoading,
}: GroupProps) {
  const [productFolderKey, setProductFolderKey] = useState<string | null>(null)
  const [sceneFolderKey, setSceneFolderKey] = useState<string | null>(null)

  useEffect(() => {
    setProductFolderKey(null)
  }, [productCategory, productQuery, groupId])

  useEffect(() => {
    setSceneFolderKey(null)
  }, [effectCategory, effectQuery, groupId])

  useEffect(() => {
    if (!sceneFolderKey) return
    onEnsureSceneFolder(sceneFolderKey)
  }, [sceneFolderKey, onEnsureSceneFolder])

  const productInputCount = useMemo(
    () =>
      products
        .filter((p) => selectedProductIds.includes(p.id))
        .reduce((n, p) => n + Math.max(1, p.assetCount ?? 1), 0),
    [products, selectedProductIds],
  )

  const productFolderMeta = useMemo(() => {
    if (!productFolderKey) return null
    const items = products.filter(
      (p) => folderCategoryLabel(p.category) === productFolderKey,
    )
    if (items.length === 0) return null
    return { label: productFolderKey, count: items.length }
  }, [products, productFolderKey])

  const sceneFolderMeta = useMemo(() => {
    if (!sceneFolderKey) return null
    const items = scenes.filter((s) => folderKeyOfScene(s) === sceneFolderKey)
    if (items.length === 0) return null
    const leaves = items.filter((s) => !s.packStub)
    // Prefer real leaf count once expanded; stub.sceneCount alone before expand.
    const count =
      leaves.length > 0
        ? leaves.length
        : items.reduce((n, s) => n + sceneFolderItemCount(s), 0)
    return { label: sceneFolderKey, count }
  }, [scenes, sceneFolderKey])

  /** Count concrete effect images (pack stub → sceneCount, not「已选 1」). */
  const selectedSceneCount = useMemo(() => {
    let n = 0
    for (const id of selectedSceneIds) {
      const scene = scenes.find((s) => s.id === id)
      n += scene ? sceneFolderItemCount(scene) : 1
    }
    return n
  }, [scenes, selectedSceneIds])

  const sceneFolderLeaves = useMemo(() => {
    if (!sceneFolderKey) return [] as ScenePick[]
    return scenes.filter(
      (s) =>
        folderKeyOfScene(s) === sceneFolderKey && !Boolean(s.packStub),
    )
  }, [scenes, sceneFolderKey])

  const sceneFolderAllSelected =
    sceneFolderLeaves.length > 0 &&
    sceneFolderLeaves.every((s) => selectedSceneIds.includes(s.id))

  return (
    <section
      className={styles.psGroupBlock}
      role="tabpanel"
      id={`ps-panel-${groupId}`}
      aria-labelledby={`ps-tab-${groupId}`}
    >
      <div className={styles.psGroupShell}>
        <div className={styles.psGroupRow}>
        <div className={styles.psGroupPane} aria-label="商品图">
          <div className={styles.psPaneTools}>
            <div className={styles.psPaneTitleCol}>
              <span className={styles.psPaneLabel}>商品图</span>
            </div>
            <Select
              className={styles.psPaneSelect}
              aria-label="商品类目"
              value={productCategory}
              onChange={(e) => onProductCategory(e.target.value)}
            >
              {productCategories.map((c) => (
                <option key={c} value={c}>
                  {c === 'all' ? '全部分类' : c}
                </option>
              ))}
            </Select>
            <div className={styles.psSearch}>
              <SearchField
                value={productQuery}
                onChange={(e) => onProductQuery(e.target.value)}
                placeholder="请输入货号"
                aria-label="请输入货号"
                onClear={() => onProductQuery('')}
              />
            </div>
            <Button
              size="sm"
              variant="primary"
              className={styles.psPaneUpload}
              leadingIcon={<Plus size={14} />}
              onClick={onOpenUploadProduct}
            >
              上传商品
            </Button>
          </div>
          <div className={styles.psFolderStatus}>
            {productFolderMeta ? (
              <>
                <button
                  type="button"
                  className={styles.psFolderBack}
                  onClick={() => setProductFolderKey(null)}
                >
                  <ChevronLeft size={12} strokeWidth={2} aria-hidden />
                  返回
                </button>
                <span className={styles.psFolderPath}>
                  {productFolderMeta.label} · {productFolderMeta.count}
                </span>
                <span className={styles.psFolderSep} aria-hidden>
                  ·
                </span>
              </>
            ) : null}
            {selectedProductIds.length > 0 ? (
              <>
                <span className={styles.psPaneMeta}>
                  已选 {selectedProductIds.length}
                  {productInputCount > selectedProductIds.length
                    ? ` · 输入商品图 ${productInputCount} 张`
                    : ''}
                </span>
                <button
                  type="button"
                  className={styles.psClearSel}
                  onClick={onClearProducts}
                >
                  清空选择
                </button>
              </>
            ) : (
              <span className={styles.psPaneMeta}>未选择</span>
            )}
          </div>
          {productsLoading && products.length === 0 ? (
            <div
              className={styles.psPickGrid}
              aria-busy="true"
              aria-label="加载商品"
            >
              {Array.from({ length: 10 }, (_, i) => (
                <div key={i} className={styles.psSkeletonCard} />
              ))}
            </div>
          ) : (
            <BrandFolderGrid
              items={products}
              categoryOf={(p) => p.category}
              selectedIds={selectedProductIds}
              variant="product"
              enteredKey={productFolderKey}
              onEnteredKeyChange={setProductFolderKey}
              onToggleFolder={onSelectProducts}
              coverOf={(p) =>
                displayCompactThumbUrl({ thumbUrl: p.url }) ?? ''
              }
              objectKeyOf={(p) => p.coverObjectKey ?? null}
              folderActionsDisabled={pending}
              onDownloadFolder={(group) =>
                onDownloadProductsByIds(group.items.map((p) => p.id))
              }
              onDeleteFolder={(group) =>
                onRemoveProducts(group.items.map((p) => p.id))
              }
              empty={
                <p className={styles.empty}>暂无商品，可上传或调整筛选</p>
              }
              renderItem={(p) => (
                <PickCard
                  key={p.id}
                  id={p.id}
                  title={p.name}
                  thumbUrl={displayCompactThumbUrl({ thumbUrl: p.url }) ?? ''}
                  objectKey={p.coverObjectKey ?? null}
                  meta={p.sku ?? null}
                  count={p.assetCount ?? 1}
                  variant="product"
                  selected={selectedProductIds.includes(p.id)}
                  actionsDisabled={pending}
                  onToggle={() => onToggleProduct(p.id)}
                  onDownload={() => onDownloadProductsByIds([p.id])}
                  onRemove={
                    p.removable ? () => onRemoveProduct(p.id) : undefined
                  }
                />
              )}
            />
          )}
        </div>

        <div className={styles.psGroupPane} aria-label="效果图">
          <div className={styles.psPaneTools}>
            <div className={styles.psPaneTitleCol}>
              <span className={styles.psPaneLabel}>效果图</span>
            </div>
            <Select
              className={styles.psPaneSelect}
              aria-label="效果类目"
              value={effectCategory}
              onChange={(e) => onEffectCategory(e.target.value)}
            >
              {sceneCategories.map((c) => (
                <option key={c} value={c}>
                  {c === 'all' ? '全部分类' : c}
                </option>
              ))}
            </Select>
            <div className={styles.psSearch}>
              <SearchField
                value={effectQuery}
                onChange={(e) => onEffectQuery(e.target.value)}
                placeholder="搜索效果图名称"
                aria-label="搜索效果图名称"
                onClear={() => onEffectQuery('')}
              />
            </div>
            <Button
              size="sm"
              variant="primary"
              className={styles.psPaneUpload}
              leadingIcon={<Upload size={14} />}
              onClick={onOpenUploadImageSet}
            >
              上传套图
            </Button>
          </div>
          <div className={styles.psFolderStatus}>
            {sceneFolderMeta ? (
              <>
                <button
                  type="button"
                  className={styles.psFolderBack}
                  onClick={() => setSceneFolderKey(null)}
                >
                  <ChevronLeft size={12} strokeWidth={2} aria-hidden />
                  返回
                </button>
                <span className={styles.psFolderPath}>
                  {sceneFolderMeta.label} · {sceneFolderMeta.count}
                </span>
                <span className={styles.psFolderSep} aria-hidden>
                  ·
                </span>
              </>
            ) : null}
            {sceneFolderMeta && sceneFolderLeaves.length > 0 ? (
              <button
                type="button"
                className={styles.psClearSel}
                onClick={() =>
                  onSelectScenes(
                    sceneFolderLeaves.map((s) => s.id),
                    !sceneFolderAllSelected,
                  )
                }
              >
                {sceneFolderAllSelected ? '取消全选' : '全选'}
              </button>
            ) : null}
            {selectedSceneIds.length > 0 ? (
              <>
                <span className={styles.psPaneMeta}>
                  已选 {selectedSceneCount}
                </span>
                <button
                  type="button"
                  className={styles.psClearSel}
                  onClick={onClearScenes}
                >
                  清空选择
                </button>
              </>
            ) : (
              <span className={styles.psPaneMeta}>未选择</span>
            )}
          </div>
          <BrandFolderGrid
            items={scenes}
            categoryOf={folderKeyOfScene}
            selectedIds={selectedSceneIds}
            variant="effect"
            enteredKey={sceneFolderKey}
            onEnteredKeyChange={setSceneFolderKey}
            onToggleFolder={onSelectScenes}
            coverOf={(s) =>
              displayCompactThumbUrl({ thumbUrl: s.thumbUrl }) ?? ''
            }
            objectKeyOf={(s) => s.thumbObjectKey ?? s.objectKey ?? null}
            countOf={sceneFolderItemCount}
            folderActionsDisabled={pending || sceneFolderLoading}
            folderLoading={(() => {
              if (sceneFolderLoading) return true
              if (!sceneFolderKey) return false
              const inFolder = scenes.filter(
                (s) => folderKeyOfScene(s) === sceneFolderKey,
              )
              // [].every(...) is true — that wrongly flashed an empty skeleton
              // and ejected the folder right after a tick/expand race.
              return (
                inFolder.length > 0 && inFolder.every((s) => Boolean(s.packStub))
              )
            })()}
            onDownloadFolder={(group) =>
              onDownloadScenesByIds(group.items.map((s) => s.id))
            }
            onDeleteFolder={(group) =>
              onRemoveScenes(group.items.map((s) => s.id))
            }
            empty={<p className={styles.empty}>暂无效果图，可上传或调整筛选</p>}
            renderItem={(s) => (
              <PickCard
                key={s.id}
                id={s.id}
                title={s.name}
                thumbUrl={
                  displayCompactThumbUrl({ thumbUrl: s.thumbUrl }) ?? ''
                }
                objectKey={s.thumbObjectKey ?? s.objectKey ?? null}
                meta={s.name}
                count={1}
                variant="effect"
                selected={selectedSceneIds.includes(s.id)}
                actionsDisabled={pending || sceneFolderLoading}
                onToggle={() => onToggleScene(s.id)}
                onDownload={() => onDownloadScenesByIds([s.id])}
                onRemove={() => onRemoveScene(s.id)}
              />
            )}
          />
        </div>
        </div>
      </div>
    </section>
  )
}

function ProductSetGroupSwitcher({
  groups,
  activeGroupId,
  activeIndex,
  onSelect,
  onPrev,
  onNext,
}: {
  groups: ProductSetWorkGroup[]
  activeGroupId: string
  activeIndex: number
  onSelect: (id: string) => void
  onPrev: () => void
  onNext: () => void
}) {
  const listboxId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const [open, setOpen] = useState(false)
  const [activeOption, setActiveOption] = useState(activeIndex)

  const atStart = activeIndex <= 0
  const atEnd = activeIndex < 0 || activeIndex >= groups.length - 1

  const activeGroup = groups[activeIndex]
  const triggerLabel =
    activeGroup && activeIndex >= 0
      ? formatGroupNavLabel(
          activeIndex,
          activeGroup.selectedProductIds.length,
          activeGroup.selectedSceneIds.length,
        )
      : '选择工作组'

  const close = useCallback(() => setOpen(false), [])

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close()
    }
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, close])

  useEffect(() => {
    if (!open) return
    setActiveOption(activeIndex >= 0 ? activeIndex : 0)
    listRef.current?.focus()
  }, [open, activeIndex])

  const pickAt = (index: number) => {
    const group = groups[index]
    if (!group) return
    onSelect(group.id)
    close()
  }

  const moveActive = (dir: 1 | -1) => {
    if (groups.length === 0) return
    setActiveOption(
      (prev) => (prev + dir + groups.length) % groups.length,
    )
  }

  const onTriggerKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (!open) setOpen(true)
      else if (e.key === 'Enter' || e.key === ' ') pickAt(activeOption)
      else moveActive(1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) setOpen(true)
      else moveActive(-1)
    }
  }

  const onListKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      moveActive(1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      moveActive(-1)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      pickAt(activeOption)
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      close()
    }
  }

  return (
    <div className={styles.psGroupSwitcher} role="toolbar" aria-label="工作组切换">
      <button
        type="button"
        className={styles.psGroupSwitcherNav}
        aria-label="上一组"
        disabled={atStart}
        onClick={onPrev}
      >
        <ChevronLeft size={16} strokeWidth={2} aria-hidden />
      </button>

      <div className={styles.psGroupSwitcherPicker} ref={rootRef}>
        <button
          type="button"
          className={cx(
            styles.psGroupSwitcherTrigger,
            open && styles.psGroupSwitcherTriggerOpen,
          )}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listboxId : undefined}
          aria-label="选择工作组"
          onClick={() => setOpen((v) => !v)}
          onKeyDown={onTriggerKeyDown}
        >
          <span className={styles.psGroupSwitcherValue}>{triggerLabel}</span>
          <ChevronDown
            size={14}
            className={styles.psGroupSwitcherChevron}
            aria-hidden
          />
        </button>

        {open ? (
          <ul
            ref={listRef}
            id={listboxId}
            className={styles.psGroupSwitcherMenu}
            role="listbox"
            tabIndex={-1}
            aria-activedescendant={`${listboxId}-opt-${activeOption}`}
            onKeyDown={onListKeyDown}
          >
            {groups.map((group, index) => {
              const prodN = group.selectedProductIds.length
              const sceneN = group.selectedSceneIds.length
              const selected = group.id === activeGroupId
              const active = index === activeOption
              return (
                <li
                  key={group.id}
                  id={`${listboxId}-opt-${index}`}
                  role="option"
                  aria-selected={selected}
                  className={cx(
                    styles.psGroupSwitcherOption,
                    selected && styles.psGroupSwitcherOptionOn,
                    active && !selected && styles.psGroupSwitcherOptionActive,
                  )}
                  onMouseEnter={() => setActiveOption(index)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pickAt(index)}
                >
                  {formatGroupNavLabel(index, prodN, sceneN)}
                </li>
              )
            })}
          </ul>
        ) : null}
      </div>

      <span className={styles.psGroupSwitcherCount} aria-live="polite">
        {activeIndex + 1}/{groups.length}
      </span>

      <button
        type="button"
        className={styles.psGroupSwitcherNav}
        aria-label="下一组"
        disabled={atEnd}
        onClick={onNext}
      >
        <ChevronRight size={16} strokeWidth={2} aria-hidden />
      </button>
    </div>
  )
}

/**
 * Multi-group product-set picker — API authority via ProductSetPort.
 */
export function ProductSetWorkspace({ onBack }: Props) {
  const ws = useProductSetWorkspace()
  const { locks } = VERTEX_REPLACE
  const { requireToken } = useApiGuard()
  const token = getSessionToken() ?? ''
  const [productUploadOpen, setProductUploadOpen] = useState(false)
  const [imageSetUploadOpen, setImageSetUploadOpen] = useState(false)
  const [imageSetGroups, setImageSetGroups] = useState<ImageSetGroup[]>([])

  const openUploadProduct = () => {
    try {
      requireToken()
    } catch {
      return
    }
    setProductUploadOpen(true)
  }
  const openUploadImageSet = () => {
    try {
      requireToken()
    } catch {
      return
    }
    setImageSetUploadOpen(true)
  }
  const onGenerateClick = () => {
    try {
      requireToken()
    } catch {
      return
    }
    void ws.generate()
  }

  useEffect(() => {
    if (!imageSetUploadOpen || !token) return
    let cancelled = false
    void fetchImageSetGroups(token)
      .then((res) => {
        if (!cancelled) setImageSetGroups(res.items)
      })
      .catch(() => {
        if (!cancelled) setImageSetGroups([])
      })
    return () => {
      cancelled = true
    }
  }, [imageSetUploadOpen, token])

  const activeIndex = useMemo(
    () => ws.workGroups.findIndex((g) => g.id === ws.activeGroupId),
    [ws.workGroups, ws.activeGroupId],
  )
  const activeGroup =
    activeIndex >= 0 ? ws.workGroups[activeIndex] : ws.workGroups[0]
  const showGroupNav = ws.workGroups.length > 1
  const useGroupSwitcher =
    showGroupNav && ws.workGroups.length > PRODUCT_SET_GROUP_TAB_LIMIT
  const groupNavHint = useGroupSwitcher ? '切换器' : '标签'

  return (
    <div className={styles.psRoot}>
      <header className={styles.psPageHead}>
        <Button size="sm" variant="ghost" onClick={onBack}>
          返回
        </Button>
        <h1 className={styles.psPageTitle}>商品套图</h1>
        <Button
          size="sm"
          variant="default"
          className={styles.psAddGroup}
          leadingIcon={<Plus size={14} />}
          onClick={ws.addGroup}
        >
          新增一组
        </Button>
        <div
          className={styles.psHeadParams}
          role="toolbar"
          aria-label="生成参数"
        >
          <span className={styles.chip} aria-label="产品">
            {VERTEX_REPLACE.displayName}
          </span>
          <span className={styles.chip} aria-label="画幅">
            {locks.ratioLocked ? '自动' : locks.ratio}
          </span>
          <span className={styles.psResToolbar} role="group" aria-label="分辨率">
            {(['1K', '2K', '4K'] as const).map((r) => (
              <button
                key={r}
                type="button"
                className={cx(
                  styles.psResBtn,
                  ws.resolution === r && styles.psResOn,
                )}
                aria-pressed={ws.resolution === r}
                onClick={() => ws.setResolution(r)}
              >
                {r}
              </button>
            ))}
          </span>
        </div>
      </header>

      {ws.error ? (
        <p className={cx(styles.flash, styles.flashErr)}>{ws.error}</p>
      ) : null}
      {ws.ok ? (
        <p className={cx(styles.flash, styles.flashOk)}>{ws.ok}</p>
      ) : null}

      <div className={styles.psGroupsScroll}>
        <div className={styles.psGroupChrome}>
          {ws.catalogLoading ? (
            <div
              className={styles.psCatalogSkeleton}
              aria-busy="true"
              aria-label="加载商品套图"
            >
              <div className={styles.psCatalogSkeletonPane}>
                <div className={styles.psSkeletonToolbar} />
                <div className={styles.psPickGrid}>
                  {Array.from({ length: 10 }, (_, i) => (
                    <div key={`p-${i}`} className={styles.psSkeletonCard} />
                  ))}
                </div>
              </div>
              <div className={styles.psCatalogSkeletonPane}>
                <div className={styles.psSkeletonToolbar} />
                <div className={cx(styles.psPickGrid, styles.psPickGridFx)}>
                  {Array.from({ length: 14 }, (_, i) => (
                    <div
                      key={`s-${i}`}
                      className={cx(styles.psSkeletonCard, styles.psSkeletonCardFx)}
                    />
                  ))}
                </div>
              </div>
            </div>
          ) : null}
          {!ws.catalogLoading && showGroupNav ? (
            useGroupSwitcher ? (
              <ProductSetGroupSwitcher
                groups={ws.workGroups}
                activeGroupId={ws.activeGroupId}
                activeIndex={activeIndex}
                onSelect={ws.setActiveGroup}
                onPrev={ws.goPrevGroup}
                onNext={ws.goNextGroup}
              />
            ) : (
              <div
                className={styles.psGroupTabs}
                role="tablist"
                aria-label="工作组"
              >
                {ws.workGroups.map((group, index) => {
                  const active = group.id === ws.activeGroupId
                  const prodN = group.selectedProductIds.length
                  const sceneN = group.selectedSceneIds.length
                  return (
                    <div
                      key={group.id}
                      className={cx(
                        styles.psGroupTab,
                        active && styles.psGroupTabOn,
                      )}
                      role="presentation"
                    >
                      <button
                        type="button"
                        role="tab"
                        id={`ps-tab-${group.id}`}
                        aria-selected={active}
                        aria-controls={`ps-panel-${group.id}`}
                        className={styles.psGroupTabBtn}
                        onClick={() => ws.setActiveGroup(group.id)}
                      >
                        {formatGroupTabLabel(index, prodN, sceneN)}
                      </button>
                      <button
                        type="button"
                        className={styles.psGroupTabClose}
                        aria-label={`关闭第 ${index + 1} 组`}
                        onClick={() => ws.removeGroup(group.id)}
                      >
                        <X size={12} strokeWidth={2} aria-hidden />
                      </button>
                    </div>
                  )
                })}
              </div>
            )
          ) : null}

          {!ws.catalogLoading && activeGroup && activeIndex >= 0 ? (
            <>
              {showGroupNav ? (
                <div className={styles.psGroupTabBar}>
                  <p className={styles.psGroupTabStatus}>
                    <strong className={styles.psGroupTabStatusHead}>
                      第 {activeIndex + 1} 组
                    </strong>{' '}
                    共 {ws.workGroups.length} 组，用上方{groupNavHint}编辑其它组
                  </p>
                  <button
                    type="button"
                    className={styles.psGroupTabDelete}
                    onClick={() => ws.removeGroup(activeGroup.id)}
                  >
                    删除本组
                  </button>
                </div>
              ) : null}

              <ProductSetGroupBlock
                key={activeGroup.id}
                groupId={activeGroup.id}
                productCategories={ws.productCategories}
                sceneCategories={ws.sceneCategories}
                selectedProductIds={activeGroup.selectedProductIds}
                selectedSceneIds={activeGroup.selectedSceneIds}
                productCategory={activeGroup.productCategory}
                productQuery={activeGroup.productQuery}
                effectCategory={activeGroup.effectCategory}
                effectQuery={activeGroup.effectQuery}
                products={ws.productsForGroup(activeGroup.id)}
                scenes={ws.scenesForGroup(activeGroup.id)}
                pending={ws.pending}
                productsLoading={ws.productsLoading}
                sceneFolderLoading={ws.sceneFolderLoading}
                onEnsureSceneFolder={ws.ensureSceneFolderLoaded}
                onProductCategory={(v) =>
                  ws.setGroupProductCategory(activeGroup.id, v)
                }
                onProductQuery={(v) =>
                  ws.setGroupProductQuery(activeGroup.id, v)
                }
                onEffectCategory={(v) =>
                  ws.setGroupEffectCategory(activeGroup.id, v)
                }
                onEffectQuery={(v) =>
                  ws.setGroupEffectQuery(activeGroup.id, v)
                }
                onToggleProduct={(id) =>
                  ws.toggleGroupProduct(activeGroup.id, id)
                }
                onToggleScene={(id) =>
                  ws.toggleGroupScene(activeGroup.id, id)
                }
                onSelectProducts={(ids, selected) =>
                  ws.selectGroupProducts(activeGroup.id, ids, selected)
                }
                onSelectScenes={(ids, selected) =>
                  ws.selectGroupScenes(activeGroup.id, ids, selected)
                }
                onClearProducts={() => ws.clearGroupProducts(activeGroup.id)}
                onClearScenes={() => ws.clearGroupScenes(activeGroup.id)}
                onOpenUploadProduct={openUploadProduct}
                onOpenUploadImageSet={openUploadImageSet}
                onRemoveProduct={(id) =>
                  ws.removeGroupProduct(activeGroup.id, id)
                }
                onRemoveScene={(id) =>
                  ws.removeGroupScene(activeGroup.id, id)
                }
                onRemoveProducts={(ids) =>
                  ws.removeGroupProducts(activeGroup.id, ids)
                }
                onRemoveScenes={(ids) =>
                  ws.removeGroupScenes(activeGroup.id, ids)
                }
                onDownloadProductsByIds={(ids) => {
                  try {
                    requireToken()
                  } catch {
                    return
                  }
                  void ws.downloadProductsByIds(activeGroup.id, ids)
                }}
                onDownloadScenesByIds={(ids) => {
                  try {
                    requireToken()
                  } catch {
                    return
                  }
                  void ws.downloadScenesByIds(activeGroup.id, ids)
                }}
              />
            </>
          ) : null}
        </div>
      </div>

      <footer className={styles.psPageFoot}>
        <div className={styles.psFootActions}>
          <span className={styles.psFootCost}>
            预估扣费 <strong>{ws.estimatedPoints}</strong> 积分（
            {VERTEX_REPLACE.displayName} × {ws.matrixJobCount} 次 ·{' '}
            {ws.resolution}）
          </span>
          <div className={styles.psFootBtns}>
            <Button variant="ghost" onClick={onBack}>
              取消
            </Button>
            <Button
              variant="primary"
              disabled={!ws.canGenerate}
              onClick={onGenerateClick}
            >
              {ws.pending ? '提交中…' : '确定'}
            </Button>
          </div>
        </div>
      </footer>

      {/* Portal past shell page-transition `transform` (vi-fade-up forwards):
          shared Dialog uses position:fixed without its own portal. */}
      {createPortal(
        <UploadProductDialog
          open={productUploadOpen}
          token={token}
          onOpenChange={setProductUploadOpen}
          onCreated={(product) => {
            if (!activeGroup) return
            ws.ingestCreatedProduct(activeGroup.id, product)
          }}
        />,
        document.body,
      )}
      {createPortal(
        <CreateImageSetDialog
          open={imageSetUploadOpen}
          token={token}
          groups={imageSetGroups}
          onOpenChange={setImageSetUploadOpen}
          onCreated={(set) => {
            if (!activeGroup) return
            ws.ingestCreatedImageSet(activeGroup.id, set)
          }}
          onGroupsChanged={() => {
            if (!token) return
            void fetchImageSetGroups(token)
              .then((res) => setImageSetGroups(res.items))
              .catch(() => setImageSetGroups([]))
          }}
        />,
        document.body,
      )}
    </div>
  )
}