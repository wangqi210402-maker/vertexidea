import type { AdminJobWindow } from '@vertexidea/shared'
import { and, desc, gte, inArray } from 'drizzle-orm'
import { jobs } from '@vertexidea/db'
import type { Db } from '../../infra/pg.js'

const WINDOW_MS = 300_000

export type FinishedJobTiming = {
  status: 'succeeded' | 'failed'
  durationMs: number
}

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(p * sorted.length) - 1),
  )
  return Math.round(sorted[index] ?? 0)
}

export function summarizeJobWindow(rows: FinishedJobTiming[]): AdminJobWindow {
  const durations = rows
    .map((row) => row.durationMs)
    .filter((ms) => Number.isFinite(ms) && ms >= 0)
    .sort((a, b) => a - b)
  return {
    windowSec: WINDOW_MS / 1000,
    succeeded: rows.filter((row) => row.status === 'succeeded').length,
    failed: rows.filter((row) => row.status === 'failed').length,
    p50: percentile(durations, 0.5),
    p95: percentile(durations, 0.95),
  }
}

export function emptyJobWindow(): AdminJobWindow {
  return { windowSec: 300, succeeded: 0, failed: 0, p50: null, p95: null }
}

/** Duration is enqueue (`createdAt`) to the terminal `updatedAt`. */
export async function loadRecentFinishedJobs(
  db: Db,
  now: number,
): Promise<FinishedJobTiming[]> {
  const since = new Date(now - WINDOW_MS)
  const rows = await db
    .select({
      status: jobs.status,
      createdAt: jobs.createdAt,
      updatedAt: jobs.updatedAt,
    })
    .from(jobs)
    .where(
      and(
        gte(jobs.updatedAt, since),
        inArray(jobs.status, ['succeeded', 'failed']),
      ),
    )
    .orderBy(desc(jobs.updatedAt))
    .limit(2000)
  return rows.flatMap((row) => {
    if (row.status !== 'succeeded' && row.status !== 'failed') return []
    return [
      {
        status: row.status,
        durationMs: row.updatedAt.getTime() - row.createdAt.getTime(),
      },
    ]
  })
}
