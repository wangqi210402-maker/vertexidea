import type { Job } from '../../api/job.js'
import type { Notification } from '../../domain/notifications.js'
import type {
  WorkbenchCapability,
  WorkbenchGuide,
  WorkbenchRecentItem,
  WorkbenchStat,
  WorkbenchSummary,
} from '../../domain/workbench.js'
import { aggregateJobProgress } from './jobs.js'

export type BuildWorkbenchSummaryInput = {
  displayName: string
  capabilities: WorkbenchCapability[]
  stats: WorkbenchStat[]
  notifications: Notification[]
  jobs: Job[]
  recentGenerations: WorkbenchRecentItem[]
  guides: WorkbenchGuide[]
  primaryCta?: { label: string; href: string }
  heroTitle?: string
  heroSubtitle?: string
}

/**
 * Assemble authoritative workbench summary for mock/api handlers.
 */
export function buildWorkbenchSummary(
  input: BuildWorkbenchSummaryInput,
): WorkbenchSummary {
  const unreadNotificationCount = input.notifications.filter((n) => !n.read).length
  const progress = aggregateJobProgress(input.jobs)
  const activeJobs = input.jobs.filter(
    (j) =>
      j.status === 'queued' ||
      j.status === 'running' ||
      j.status === 'partial',
  )

  const hour = new Date().getHours()
  const greeting =
    hour < 12 ? `早上好，${input.displayName}` : hour < 18
      ? `下午好，${input.displayName}`
      : `晚上好，${input.displayName}`

  return {
    greeting,
    heroTitle: input.heroTitle ?? '工作台',
    heroSubtitle:
      input.heroSubtitle ??
      `进行中任务 ${progress.activeCount} · 未读通知 ${unreadNotificationCount}`,
    primaryCta: input.primaryCta ?? {
      label: '开始创作',
      href: '/imagegen/creative',
    },
    capabilities: input.capabilities,
    stats: input.stats,
    notifications: input.notifications,
    unreadNotificationCount,
    activeJobs,
    recentGenerations: input.recentGenerations,
    guides: input.guides,
  }
}

/** Compact counter helper for stats strips. */
export function countBy<T>(
  items: readonly T[],
  keyFn: (item: T) => string,
): Record<string, number> {
  const out: Record<string, number> = {}
  for (const item of items) {
    const key = keyFn(item)
    out[key] = (out[key] ?? 0) + 1
  }
  return out
}
