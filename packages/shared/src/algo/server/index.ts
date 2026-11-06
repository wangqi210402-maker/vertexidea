/**
 * Server-authoritative pure algorithms.
 *
 * FOR `apps/api` (and workers) ONLY.
 * `apps/web` must NOT import this entry — consume results via `/api/v0` HTTP.
 */
export {
  createEntityIndex,
  type IndexableEntity,
  type EntityIndex,
} from './entity-index.js'

export { searchRank, type SearchHit } from './search.js'

export { paginate, cursorPage, type PaginateOptions, type CursorPageOptions } from './paginate.js'

export { aggregateJobProgress } from './jobs.js'

export {
  buildWorkbenchSummary,
  countBy,
  type BuildWorkbenchSummaryInput,
} from './summary.js'

export { markNotificationsRead } from './notifications.js'

export {
  quotaPrecheck,
  type QuotaSnapshot,
  type QuotaPrecheckRequest,
  type QuotaPrecheckResult,
} from './quota.js'
