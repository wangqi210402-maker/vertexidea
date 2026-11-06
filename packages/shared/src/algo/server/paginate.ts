import type { Page } from '../../api/pagination.js'
import {
  DEFAULT_PAGE,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
} from '../../api/pagination.js'

export type PaginateOptions = {
  page?: number
  pageSize?: number
}

/**
 * Offset pagination over an already-ordered array.
 */
export function paginate<T>(
  items: readonly T[],
  options: PaginateOptions = {},
): Page<T> {
  const page = Math.max(1, Math.floor(options.page ?? DEFAULT_PAGE))
  const rawSize = Math.floor(options.pageSize ?? DEFAULT_PAGE_SIZE)
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, rawSize))
  const total = items.length
  const start = (page - 1) * pageSize
  const slice = items.slice(start, start + pageSize)
  const hasMore = start + pageSize < total

  return {
    items: slice,
    page,
    pageSize,
    total,
    nextCursor: hasMore ? String(page + 1) : null,
  }
}

export type CursorPageOptions = {
  cursor?: string | null
  pageSize?: number
  /** Encode cursor from item; default uses string id field when present. */
  getCursor?: (item: unknown, index: number) => string
}

/**
 * Cursor pagination: `cursor` is the last seen item's cursor (exclusive).
 * `nextCursor` is the last item of the returned page when more remain.
 */
export function cursorPage<T>(
  items: readonly T[],
  options: CursorPageOptions = {},
): Page<T> {
  const rawSize = Math.floor(options.pageSize ?? DEFAULT_PAGE_SIZE)
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, rawSize))
  const getCursor =
    options.getCursor ??
    ((item: unknown, index: number) => {
      if (
        item &&
        typeof item === 'object' &&
        'id' in item &&
        typeof (item as { id: unknown }).id === 'string'
      ) {
        return (item as { id: string }).id
      }
      return String(index)
    })

  let start = 0
  if (options.cursor) {
    const idx = items.findIndex((item, i) => getCursor(item, i) === options.cursor)
    start = idx >= 0 ? idx + 1 : 0
  }

  const slice = items.slice(start, start + pageSize)
  const last = slice[slice.length - 1]
  const lastIndex = start + slice.length - 1
  const hasMore = start + pageSize < items.length

  return {
    items: slice,
    page: 1,
    pageSize,
    total: items.length,
    nextCursor:
      hasMore && last !== undefined ? getCursor(last, lastIndex) : null,
  }
}
