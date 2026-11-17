import { useEffect, type ReactNode } from 'react'
import { signedMediaPinKey } from '@vertexidea/shared'
import { Check, Download, Minus, Trash, cx } from '@vertexidea/ui'
import { SignedMediaImg } from '../../../components/SignedMediaImg'
import styles from '../imagegen.module.css'
import {
  folderSelectionState,
  folderToggleIds,
  folderToggleRequestIds,
  groupByCategoryFolder,
  overviewFolderItems,
  type CategoryFolderGroup,
} from './folder-grid'

type Props<T extends { id: string }> = {
  items: T[]
  categoryOf: (item: T) => string | null | undefined
  selectedIds: readonly string[]
  empty: ReactNode
  /** null = folder overview; set = entered that category folder. */
  enteredKey: string | null
  onEnteredKeyChange: (key: string | null) => void
  onToggleFolder: (ids: string[], selected: boolean) => void
  renderItem: (item: T) => ReactNode
  coverOf: (item: T) => string
  /** Object key for cover SignedMediaImg. Catalog keys are not pinned. */
  objectKeyOf?: (item: T) => string | null | undefined
  /** Folder caption count; defaults to items.length (use sceneCount for 套图 stubs). */
  countOf?: (item: T) => number
  variant?: 'product' | 'effect'
  onDownloadFolder?: (group: CategoryFolderGroup<T>) => void
  onDeleteFolder?: (group: CategoryFolderGroup<T>) => void
  folderActionsDisabled?: boolean
  /** Show skeleton tiles inside an entered folder while lazy-loading. */
  folderLoading?: boolean
}

/**
 * Folder grid with enter / multi-select.
 * Callers choose the folder key via `categoryOf` — products use 类目,
 * effects use 套图 `folderKey` (not 平底鞋/短靴 类目).
 */
export function BrandFolderGrid<T extends { id: string }>({
  items,
  categoryOf,
  selectedIds,
  empty,
  enteredKey,
  onEnteredKeyChange,
  onToggleFolder,
  renderItem,
  coverOf,
  objectKeyOf,
  countOf,
  variant = 'product',
  onDownloadFolder,
  onDeleteFolder,
  folderActionsDisabled = false,
  folderLoading = false,
}: Props<T>) {
  const groups = groupByCategoryFolder(items, categoryOf)
  const entered = enteredKey
    ? (groups.find((group) => group.key === enteredKey) ?? null)
    : null
  const selectedSet = new Set(selectedIds)
  const showFolderActions = Boolean(onDownloadFolder || onDeleteFolder)
  const gridClass = cx(
    styles.psPickGrid,
    variant === 'effect' && styles.psPickGridFx,
  )

  useEffect(() => {
    // While a folder is still resolving (stub → real scenes), keep enteredKey.
    // Ejecting early made the whole grid blank right after tick/enter.
    if (enteredKey && !entered && !folderLoading) onEnteredKeyChange(null)
  }, [enteredKey, entered, folderLoading, onEnteredKeyChange])

  if (enteredKey && (folderLoading || entered)) {
    if (folderLoading || !entered) {
      return (
        <div className={gridClass} aria-busy="true" aria-label="加载套图中">
          {Array.from({ length: 12 }, (_, i) => (
            <div
              key={i}
              className={cx(
                styles.psSkeletonCard,
                variant === 'effect' && styles.psSkeletonCardFx,
              )}
            />
          ))}
        </div>
      )
    }
    const visible = entered.items.filter((item) => {
      // Hide pack stubs once real scenes exist, or while still the only row.
      const any = item as T & { packStub?: boolean }
      return !any.packStub
    })
    return (
      <div className={gridClass}>
        {visible.length === 0 ? empty : visible.map(renderItem)}
      </div>
    )
  }

  if (groups.length === 0) {
    return <div className={gridClass}>{empty}</div>
  }

  return (
    <div className={gridClass}>
      {groups.map((group) => {
        // Effect packs: show stub on overview; selection state tracks leaf ids.
        const displayItems = overviewFolderItems(group.items)
        const stateIds = folderToggleIds(group.items)
        const requestIds = folderToggleRequestIds(group.items)
        const { allSelected, partial } = folderSelectionState(
          stateIds,
          selectedSet,
        )
        const coverItem = displayItems[0]!
        const cover = coverOf(coverItem)
        const coverKey = objectKeyOf?.(coverItem) ?? null
        return (
          <article
            key={group.key}
            title={group.label}
            className={cx(
              styles.psFolderCard,
              variant === 'effect' && styles.psFolderCardFx,
              (allSelected || partial) && styles.psFolderOn,
              showFolderActions && styles.psFolderActionsOn,
            )}
          >
            <button
              type="button"
              className={styles.psFolderEnter}
              aria-label={`进入${group.label}`}
              onClick={() => onEnteredKeyChange(group.key)}
            >
              {cover ? (
                <SignedMediaImg
                  objectKey={signedMediaPinKey(coverKey)}
                  src={cover}
                  alt=""
                  loading="lazy"
                  fallback={<span className={styles.psFolderBlank} aria-hidden />}
                />
              ) : (
                <span className={styles.psFolderBlank} aria-hidden />
              )}
              <span
                className={cx(
                  styles.psFolderScrim,
                  allSelected && styles.psFolderScrimOn,
                )}
                aria-hidden
              />
            </button>
            <button
              type="button"
              className={cx(
                styles.psFolderTick,
                (allSelected || partial) && styles.psFolderTickOn,
              )}
              aria-label={
                allSelected
                  ? `取消选择${group.label}`
                  : `选择${group.label}全部`
              }
              aria-pressed={allSelected}
              onClick={(e) => {
                e.stopPropagation()
                onToggleFolder(requestIds, !allSelected)
              }}
            >
              {partial ? (
                <Minus size={11} strokeWidth={2.5} />
              ) : (
                <Check size={11} strokeWidth={2.5} />
              )}
            </button>
            <span className={styles.psPickCap} aria-hidden>
              {group.label} ·{' '}
              {countOf
                ? displayItems.reduce(
                    (n, item) => n + Math.max(1, countOf(item)),
                    0,
                  )
                : displayItems.length}
            </span>
            {showFolderActions ? (
              <div className={styles.psFolderActions}>
                {onDownloadFolder ? (
                  <button
                    type="button"
                    className={styles.psFolderActionBtn}
                    aria-label={`下载${group.label}`}
                    disabled={folderActionsDisabled}
                    onClick={(e) => {
                      e.stopPropagation()
                      const leaves = group.items.filter(
                        (item) =>
                          !(item as T & { packStub?: boolean }).packStub,
                      )
                      onDownloadFolder({
                        ...group,
                        items: leaves.length > 0 ? leaves : displayItems,
                      })
                    }}
                  >
                    <Download size={14} />
                  </button>
                ) : null}
                {onDeleteFolder ? (
                  <button
                    type="button"
                    className={styles.psFolderActionBtn}
                    aria-label={`删除${group.label}`}
                    disabled={folderActionsDisabled}
                    onClick={(e) => {
                      e.stopPropagation()
                      const leaves = group.items.filter(
                        (item) =>
                          !(item as T & { packStub?: boolean }).packStub,
                      )
                      onDeleteFolder({
                        ...group,
                        items: leaves.length > 0 ? leaves : displayItems,
                      })
                    }}
                  >
                    <Trash size={14} />
                  </button>
                ) : null}
              </div>
            ) : null}
          </article>
        )
      })}
    </div>
  )
}