/**
 * Virtual thumb grid — port of shore `VirtualThumbGrid` (@tanstack/react-virtual).
 *
 * Thumbnail “档位” vs shore:
 * - Same: density → column presets (lg/md/sm/detail), measured cell `sizes`,
 *   viewport `fetchPriority` high|low for visible vs overscan rows.
 * - Different: shore `MockImage` + `object-image-cache` priority queue and
 *   optional identity/fallback object keys. Vertexidea product covers use a
 *   single API signed `coverUrl` (no separate lg/md/sm object keys / image
 *   CDN variants). Density changes cell size + img `sizes`/`loading` only.
 */
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { cx } from '@vertexidea/ui'
import {
  isNearScrollEnd,
  layoutThumbGrid,
  measureContentWidth,
  nextMeasuredWidth,
  resolveLayoutWidth,
  type VirtualThumbColumns,
} from './virtual-thumb-grid-layout'
import styles from './virtual-thumb-grid.module.css'

export type FetchPriority = 'high' | 'low'

export type VirtualThumbRenderMeta = {
  fetchPriority: FetchPriority
  /** Hint for `<img sizes>` — derived from measured cell width. */
  sizes: string
  cellSize: number
}

export type { VirtualThumbColumns }
export {
  colsForWidth,
  isNearScrollEnd,
  layoutThumbGrid,
  measureContentWidth,
  nextMeasuredWidth,
  PRODUCT_PAGE_THUMB_COLS,
  productPageColumnsForDensity,
  resolveLayoutWidth,
} from './virtual-thumb-grid-layout'

const DEFAULT_NEAR_END_THRESHOLD_PX = 400

/**
 * Scroll-clipped thumb grid that only mounts visible rows (+ overscan).
 * Port of shore `VirtualThumbGrid` — CSS-module styling, no Tailwind.
 */
export function VirtualThumbGrid<T>({
  items,
  getKey,
  renderItem,
  columns,
  gap = 8,
  labelExtra = 0,
  overscan = 2,
  className,
  empty,
  onNearEnd,
  nearEndThreshold = DEFAULT_NEAR_END_THRESHOLD_PX,
}: {
  items: T[]
  getKey: (item: T) => string
  renderItem: (item: T, meta: VirtualThumbRenderMeta) => ReactNode
  columns: VirtualThumbColumns
  gap?: number
  labelExtra?: number
  overscan?: number
  className?: string
  empty?: ReactNode
  onNearEnd?: () => void
  nearEndThreshold?: number
}) {
  const parentRef = useRef<HTMLDivElement>(null)
  const widthRef = useRef(0)
  const onNearEndRef = useRef(onNearEnd)
  onNearEndRef.current = onNearEnd
  const [width, setWidth] = useState(0)

  useEffect(() => {
    const el = parentRef.current
    if (!el) return

    let raf = 0
    const publish = (measured: number) => {
      const next = nextMeasuredWidth(widthRef.current, measured)
      if (Math.abs(widthRef.current - next) < 0.5) return
      widthRef.current = next
      setWidth(next)
    }
    const read = () => publish(measureContentWidth(el))

    const ro = new ResizeObserver(() => {
      read()
    })
    ro.observe(el)
    read()
    raf = requestAnimationFrame(read)

    const onVisible = () => {
      if (document.visibilityState === 'visible') read()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pageshow', read)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pageshow', read)
    }
  }, [])

  const layoutWidth = resolveLayoutWidth(width)
  const layout = layoutThumbGrid({
    width: layoutWidth,
    columns,
    gap,
    labelExtra,
    itemCount: items.length,
  })
  const { colCount, rowCount, cellSize, rowHeight } = layout
  const rowSize = rowHeight + gap

  // TanStack Virtual returns unstable function identities; React Compiler skips this component.
  // eslint-disable-next-line react-hooks/incompatible-library -- required for row virtualization
  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => parentRef.current,
    estimateSize: () => rowSize,
    overscan,
  })

  const measureKey = `${colCount}:${Math.round(rowSize * 100) / 100}:${items.length}`
  useEffect(() => {
    virtualizer.measure()
  }, [measureKey, virtualizer])

  useEffect(() => {
    const el = parentRef.current
    if (!el || !onNearEnd) return

    const check = () => {
      if (
        isNearScrollEnd({
          scrollOffset: el.scrollTop,
          clientHeight: el.clientHeight,
          totalSize: virtualizer.getTotalSize(),
          threshold: nearEndThreshold,
        })
      ) {
        onNearEndRef.current?.()
      }
    }

    el.addEventListener('scroll', check, { passive: true })
    check()
    return () => {
      el.removeEventListener('scroll', check)
    }
  }, [onNearEnd, nearEndThreshold, measureKey, virtualizer])

  const sizesHint = `${Math.max(64, Math.round(cellSize))}px`

  return (
    <div ref={parentRef} className={cx(styles.scrollport, className)}>
      {items.length === 0 ? (
        empty
      ) : (
        <div
          className={styles.inner}
          style={{ height: Math.max(virtualizer.getTotalSize(), rowHeight) }}
        >
          {virtualizer.getVirtualItems().map((virtualRow) => {
            const start = virtualRow.index * colCount
            const rowItems = items.slice(start, start + colCount)
            const scrollOffset = virtualizer.scrollOffset ?? 0
            const viewportSize = parentRef.current?.clientHeight ?? rowHeight
            const inViewport =
              virtualRow.end > scrollOffset &&
              virtualRow.start < scrollOffset + viewportSize
            const fetchPriority: FetchPriority = inViewport ? 'high' : 'low'
            const rowStyle: CSSProperties = {
              transform: `translateY(${virtualRow.start}px)`,
              height: rowHeight,
              width: layoutWidth > 0 ? layoutWidth : '100%',
              display: 'grid',
              gridTemplateColumns: layout.gridTemplateColumns,
              gap,
            }
            return (
              <div key={virtualRow.key} className={styles.row} style={rowStyle}>
                {rowItems.map((item) => (
                  <div
                    key={getKey(item)}
                    className={styles.cell}
                    style={{ width: cellSize, height: cellSize }}
                  >
                    {renderItem(item, {
                      fetchPriority,
                      sizes: sizesHint,
                      cellSize,
                    })}
                  </div>
                ))}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
