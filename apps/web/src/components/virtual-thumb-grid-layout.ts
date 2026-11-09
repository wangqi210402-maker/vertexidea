/** Pure layout helpers shared by VirtualThumbGrid + unit tests (no React). */

export type VirtualThumbColumns = {
  base: number
  sm?: number
  md?: number
  lg?: number
}

export function colsForWidth(width: number, bp: VirtualThumbColumns): number {
  if (width >= 1024 && bp.lg != null) return bp.lg
  if (width >= 768 && bp.md != null) return bp.md
  if (width >= 640 && bp.sm != null) return bp.sm
  return bp.base
}

export function measureContentWidth(el: HTMLElement): number {
  const style = getComputedStyle(el)
  const paddingX =
    (Number.parseFloat(style.paddingLeft) || 0) +
    (Number.parseFloat(style.paddingRight) || 0)
  return Math.max(0, el.clientWidth - paddingX)
}

export function nextMeasuredWidth(prev: number, measured: number): number {
  if (measured > 0) return measured
  return prev > 0 ? prev : 0
}

export function resolveLayoutWidth(measured: number): number {
  return measured > 0 ? measured : 0
}

const DEFAULT_NEAR_END_THRESHOLD_PX = 400

export function isNearScrollEnd(input: {
  scrollOffset: number
  clientHeight: number
  totalSize: number
  threshold?: number
}): boolean {
  const threshold = input.threshold ?? DEFAULT_NEAR_END_THRESHOLD_PX
  if (input.clientHeight <= 0) return false
  return (
    input.scrollOffset + input.clientHeight >=
    Math.max(0, input.totalSize - threshold)
  )
}

export function layoutThumbGrid(input: {
  width: number
  columns: VirtualThumbColumns
  gap: number
  labelExtra?: number
  itemCount: number
}) {
  const { width, columns, gap, labelExtra = 0, itemCount } = input
  const colCount = width > 0 ? colsForWidth(width, columns) : columns.base
  const rowCount = itemCount === 0 ? 0 : Math.ceil(itemCount / colCount)
  const cellSize =
    width > 0 && colCount > 0
      ? Math.max(1, (width - gap * (colCount - 1)) / colCount)
      : 96
  const rowHeight = cellSize + labelExtra
  return {
    colCount,
    rowCount,
    cellSize,
    rowHeight,
    gridTemplateColumns: `repeat(${colCount}, ${cellSize}px)`,
  }
}

export const PRODUCT_PAGE_THUMB_COLS = {
  lg: { base: 2, sm: 3, lg: 4 } satisfies VirtualThumbColumns,
  md: { base: 2, sm: 3, md: 4, lg: 5 } satisfies VirtualThumbColumns,
  sm: { base: 2, sm: 3, md: 4, lg: 6 } satisfies VirtualThumbColumns,
  detail: { base: 2, sm: 2, md: 3, lg: 3 } satisfies VirtualThumbColumns,
} as const

export function productPageColumnsForDensity(
  density: keyof typeof PRODUCT_PAGE_THUMB_COLS,
): VirtualThumbColumns {
  return PRODUCT_PAGE_THUMB_COLS[density] ?? PRODUCT_PAGE_THUMB_COLS.md
}
