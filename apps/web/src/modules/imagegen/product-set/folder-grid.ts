/**
 * Folder grouping for product-set pickers.
 * - Product side: outer = 类目/品牌 folder; inner = SKU product.
 * - Effect side: outer = 套图 folder (folderKey, e.g. 平底鞋06S8J4); inner = single image.
 *   类目 (平底鞋/短靴) stays on the filter dropdown via ScenePick.category.
 */

export type CategoryFolderGroup<T> = {
  key: string
  label: string
  items: T[]
}

export function folderCategoryLabel(
  category: string | null | undefined,
): string {
  const label = (category ?? '').trim()
  return label || '未分组'
}

export function groupByCategoryFolder<T>(
  items: T[],
  categoryOf: (item: T) => string | null | undefined,
): CategoryFolderGroup<T>[] {
  const map = new Map<string, T[]>()
  for (const item of items) {
    const label = folderCategoryLabel(categoryOf(item))
    const list = map.get(label)
    if (list) list.push(item)
    else map.set(label, [item])
  }
  return [...map.entries()].map(([label, groupItems]) => ({
    key: label,
    label,
    items: groupItems,
  }))
}

export function folderSelectionState(
  itemIds: readonly string[],
  selectedIds: ReadonlySet<string> | readonly string[],
): { selectedCount: number; allSelected: boolean; partial: boolean } {
  const selected =
    selectedIds instanceof Set ? selectedIds : new Set(selectedIds)
  const selectedCount = itemIds.filter((id) => selected.has(id)).length
  const allSelected = itemIds.length > 0 && selectedCount === itemIds.length
  const partial = selectedCount > 0 && !allSelected
  return { selectedCount, allSelected, partial }
}

/** Apply folder multi-select: select=true adds ids; false removes them. */
export function applyFolderSelection(
  currentIds: readonly string[],
  folderIds: readonly string[],
  selected: boolean,
): string[] {
  const drop = new Set(folderIds)
  const kept = currentIds.filter((id) => !drop.has(id))
  return selected ? [...kept, ...folderIds] : kept
}
