/** Offset + optional cursor list page returned by list endpoints. */
export type Page<T> = {
  items: T[]
  page: number
  pageSize: number
  total: number
  nextCursor?: string | null
}

export type PageQuery = {
  page?: number
  pageSize?: number
  cursor?: string | null
}

export const DEFAULT_PAGE = 1
export const DEFAULT_PAGE_SIZE = 20
export const MAX_PAGE_SIZE = 100

export function normalizePageQuery(query: PageQuery = {}): {
  page: number
  pageSize: number
  cursor: string | null
} {
  const page = Math.max(1, Math.floor(query.page ?? DEFAULT_PAGE))
  const rawSize = Math.floor(query.pageSize ?? DEFAULT_PAGE_SIZE)
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, rawSize))
  return {
    page,
    pageSize,
    cursor: query.cursor ?? null,
  }
}

export function emptyPage<T>(page = DEFAULT_PAGE, pageSize = DEFAULT_PAGE_SIZE): Page<T> {
  return { items: [], page, pageSize, total: 0, nextCursor: null }
}
