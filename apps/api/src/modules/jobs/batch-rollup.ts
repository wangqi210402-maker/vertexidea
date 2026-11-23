import { asc, eq } from 'drizzle-orm'
import { jobs } from '@vertexidea/db'
import {
  JobRole,
  RealtimeEventType,
  rollupBatchFromUnits,
  type JobFailedPayload,
  type JobProgressPayload,
  type JobStatus,
  type JobSucceededPayload,
  type RealtimeEventType as RealtimeEventTypeName,
} from '@vertexidea/shared'
import type { Db } from '../../infra/pg.js'
import type { SseHub } from '../realtime/sse-hub.js'
import { HotResource, type ReadCache } from '../../infra/read-cache.js'
import {
  applyLiveProgress,
  clearJobLive,
  readJobLives,
  setJobLive,
  type JobLiveRedis,
} from './lifecycle/live.js'
import {
  rememberFinishedJob,
  type FinishedWindowWriteRedis,
} from '../system/job-window.js'

/**
 * Recompute batch parent status/progress from children and emit SSE on the parent.
 * No-op when `unitJobId` is a root (no parent) or parent is missing.
 */
export async function rollupBatchAfterUnit(deps: {
  db: Db
  unitJobId: string
  sse?: Pick<SseHub, 'publish' | 'channelForJob' | 'channelForUser'>
  hot?: ReadCache
  /** Present in the worker. Parent progress stays here until the batch finishes. */
  redis?: Pick<JobLiveRedis, 'eval' | 'hgetall' | 'del'> &
    Partial<FinishedWindowWriteRedis>
}): Promise<{ parentId: string; status: JobStatus; progress: number } | null> {
  const [unit] = await deps.db
    .select({
      id: jobs.id,
      parentId: jobs.parentId,
      orgId: jobs.orgId,
      projectId: jobs.projectId,
      userId: jobs.userId,
    })
    .from(jobs)
    .where(eq(jobs.id, deps.unitJobId))
    .limit(1)

  if (!unit?.parentId) return null

  const children = await deps.db
    .select({
      id: jobs.id,
      status: jobs.status,
      progress: jobs.progress,
    })
    .from(jobs)
    .where(eq(jobs.parentId, unit.parentId))
    .orderBy(asc(jobs.unitIndex))

  if (children.length < 1) return null

  const openChildIds = children
    .filter((child) => child.status === 'queued' || child.status === 'running')
    .map((child) => child.id)
  const live = deps.redis
    ? await readJobLives(deps.redis, openChildIds)
    : new Map()
  const rolled = rollupBatchFromUnits(
    children.map((child) => {
      const overlaid = applyLiveProgress(
        { status: child.status, progress: child.progress },
        live.get(child.id),
      )
      return {
        status: overlaid.status as JobStatus,
        progress: overlaid.progress,
      }
    }),
  )

  const terminal =
    rolled.status === 'succeeded' ||
    rolled.status === 'failed' ||
    rolled.status === 'partial'

  if (!terminal && deps.redis) {
    try {
      await setJobLive(deps.redis, unit.parentId, {
        status: rolled.status === 'running' ? 'running' : 'queued',
        progress: rolled.progress,
      })
    } catch (err) {
      console.error(`[jobs] batch live ${unit.parentId}`, err)
    }
  } else {
    const finishedAt = new Date()
    const saved = await deps.db
      .update(jobs)
      .set({
        status: rolled.status,
        progress: rolled.progress,
        updatedAt: finishedAt,
        ...(rolled.status === 'failed'
          ? { errorMessage: '批次内全部单元失败' }
          : rolled.status === 'partial'
            ? { errorMessage: '批次部分单元失败' }
            : rolled.status === 'succeeded'
              ? { errorMessage: null }
              : {}),
      })
      .where(eq(jobs.id, unit.parentId))
      .returning({ createdAt: jobs.createdAt })

    const createdAt = saved[0]?.createdAt
    const writer = deps.redis
    if (
      (rolled.status === 'succeeded' || rolled.status === 'failed') &&
      createdAt instanceof Date &&
      writer &&
      typeof writer.zadd === 'function' &&
      typeof writer.zremrangebyscore === 'function'
    ) {
      await rememberFinishedJob(
        {
          zadd: writer.zadd.bind(writer),
          zremrangebyscore: writer.zremrangebyscore.bind(writer),
        },
        {
          jobId: unit.parentId,
          status: rolled.status,
          createdAt,
          finishedAt,
        },
      )
    }

    if (deps.hot) {
      try {
        await deps.hot.invalidateMany(
          { orgId: unit.orgId, projectId: unit.projectId },
          [HotResource.jobs, HotResource.workbench],
        )
      } catch {
        /* hot keys expire on their own */
      }
    }
    if (deps.redis) {
      try {
        await clearJobLive(deps.redis, unit.parentId)
      } catch {
        /* key expires on its own */
      }
    }
  }

  if (deps.sse) {
    try {
      await publishParentRollup(deps.sse, {
        parentId: unit.parentId,
        projectId: unit.projectId,
        userId: unit.userId,
        status: rolled.status,
        progress: rolled.progress,
      })
    } catch (err) {
      console.error(`[jobs] batch rollup sse ${unit.parentId}`, err)
    }
  }

  return {
    parentId: unit.parentId,
    status: rolled.status,
    progress: rolled.progress,
  }
}

async function publishParentRollup(
  sse: Pick<SseHub, 'publish' | 'channelForJob' | 'channelForUser'>,
  args: {
    parentId: string
    projectId: string
    userId: string
    status: JobStatus
    progress: number
  },
): Promise<void> {
  let type: RealtimeEventTypeName = RealtimeEventType.JobProgress
  let payload: JobProgressPayload | JobSucceededPayload | JobFailedPayload = {
    progress: args.progress,
  }

  if (args.status === 'succeeded') {
    type = RealtimeEventType.JobSucceeded
    payload = { outputIds: [] }
  } else if (args.status === 'failed') {
    type = RealtimeEventType.JobFailed
    payload = { errorMessage: '批次内全部单元失败' }
  } else {
    type = RealtimeEventType.JobProgress
    payload = { progress: args.progress }
  }

  const event = {
    type,
    jobId: args.parentId,
    projectId: args.projectId,
    payload,
  }
  await sse.publish(sse.channelForJob(args.parentId), event)
  await sse.publish(sse.channelForUser(args.userId), event)
}

/** Defensive: never enqueue a batch parent. */
export function assertExecutableJobRole(role: string | null | undefined): void {
  if (role === JobRole.Batch) {
    throw new Error('批次父任务不可执行')
  }
}
