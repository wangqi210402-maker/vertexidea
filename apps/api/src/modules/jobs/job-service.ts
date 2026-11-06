import { Queue } from 'bullmq'
import { eq, desc, and } from 'drizzle-orm'
import { jobs, jobOutputs } from '@vertexidea/db'
import {
  isModuleId,
  type CreateJobRequest,
  type Job,
  type JobOutput,
  type JobStatus,
  type Page,
} from '@vertexidea/shared'
import type { Db } from '../../infra/pg.js'
import { newId } from '../../infra/ids.js'
import { AppError } from '../../http/errors.js'
import { reserveQuota } from '../../infra/quota.js'
import type { Redis } from 'ioredis'
import type { AuthContext } from '../identity/auth-service.js'
import type { WalletService } from '../billing/wallet-service.js'

/** BullMQ ≥5 rejects `:` in queue names. */
export const JOB_QUEUE_NAME = 'queue-jobs'

export type JobQueuePayload = {
  jobId: string
  orgId: string
  projectId: string
  userId: string
  module: string
  feature: string
  input: unknown
  costPoints: number
  providerKey?: string | null
}

const DEFAULT_JOB_COST = 30
const MAX_ACTIVE_JOBS = 10

export function estimateCostFallback(req: CreateJobRequest): number {
  if (req.module === 'videogen') return 80
  if (req.feature === 'bg-replace') return 40
  if (req.feature === 'product-set') return 50
  return DEFAULT_JOB_COST
}

/** @deprecated use estimateCostFallback — kept for tests/callers */
export function estimateCost(req: CreateJobRequest): number {
  return estimateCostFallback(req)
}

export type JobPricingPort = {
  quotePerCall(modelId: string | null | undefined): Promise<number | null>
  quoteByChannelModelKey(
    channelId: string,
    modelKey: string,
  ): Promise<number | null>
}

export type JobChannelPort = {
  assertJobRoute(input: {
    modelId?: string
    modelKey?: string
    channelId?: string
    providerKey?: string
  } | null): Promise<{
    channelId: string
    modelId: string
    modelKey: string
  } | null>
}

export class JobService {
  constructor(
    private readonly db: Db,
    private readonly redis: Redis,
    private readonly queue: Queue<JobQueuePayload>,
    private readonly wallet: WalletService,
    private readonly resolveOutputUrl?: (
      objectKey: string | null,
      fallbackUrl: string | null,
    ) => Promise<string | undefined>,
    private readonly pricing?: JobPricingPort,
    private readonly channels?: JobChannelPort,
  ) {}

  // resolveOutputUrl: prefer live signed URL from objectKey; fall back to stored url

  async resolveCostPoints(body: CreateJobRequest): Promise<number> {
    const input = (body.input ?? {}) as {
      modelId?: string
      modelKey?: string
      channelId?: string
      providerKey?: string
    }
    if (this.pricing) {
      if (input.modelId) {
        const points = await this.pricing.quotePerCall(input.modelId)
        if (points != null) return points
      }
      const channelId = input.channelId ?? input.providerKey
      if (channelId && input.modelKey) {
        const points = await this.pricing.quoteByChannelModelKey(
          channelId,
          input.modelKey,
        )
        if (points != null) return points
      }
    }
    return estimateCostFallback(body)
  }

  async create(auth: AuthContext, body: CreateJobRequest): Promise<Job> {
    if (!body.module || !isModuleId(body.module)) {
      throw AppError.validation('module invalid')
    }
    if (!body.feature || typeof body.feature !== 'string') {
      throw AppError.validation('feature required')
    }

    const input = (body.input ?? {}) as {
      modelId?: string
      modelKey?: string
      channelId?: string
      providerKey?: string
    }

    // Channel gate before reserve — closed channel ⇒ no enqueue
    let providerKey: string | null =
      typeof input.providerKey === 'string'
        ? input.providerKey
        : typeof input.channelId === 'string'
          ? input.channelId
          : null
    if (this.channels) {
      const route = await this.channels.assertJobRoute(input)
      if (route) {
        providerKey = route.channelId
      }
    }

    const costPoints = await this.resolveCostPoints(body)
    await this.wallet.syncRedis(auth.orgId)

    const reserved = await reserveQuota(this.redis, auth.orgId, costPoints, {
      maxActiveJobs: MAX_ACTIVE_JOBS,
    })
    if (!reserved.ok) {
      throw AppError.quota(reserved.message, reserved.details)
    }

    const now = new Date()
    const id = newId('job')

    try {
      await this.db.insert(jobs).values({
        id,
        orgId: auth.orgId,
        projectId: auth.projectId,
        userId: auth.userId,
        module: body.module,
        feature: body.feature,
        status: 'queued',
        progress: 0,
        costPoints,
        input: body.input ?? {},
        providerKey,
        providerRef: null,
        createdAt: now,
        updatedAt: now,
      })

      await this.queue.add(
        'execute',
        {
          jobId: id,
          orgId: auth.orgId,
          projectId: auth.projectId,
          userId: auth.userId,
          module: body.module,
          feature: body.feature,
          input: body.input ?? {},
          costPoints,
          providerKey,
        },
        {
          jobId: id,
          removeOnComplete: 1000,
          removeOnFail: 5000,
          attempts: 1,
        },
      )
    } catch (err) {
      await this.wallet.rollbackJobReserve({
        orgId: auth.orgId,
        cost: costPoints,
      })
      throw err
    }

    return {
      id,
      module: body.module,
      feature: body.feature,
      status: 'queued',
      progress: 0,
      costPoints,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      input: body.input ?? {},
      outputs: [],
    }
  }

  async get(auth: AuthContext, jobId: string): Promise<Job> {
    const [row] = await this.db
      .select()
      .from(jobs)
      .where(and(eq(jobs.id, jobId), eq(jobs.orgId, auth.orgId)))
      .limit(1)
    if (!row) throw AppError.notFound('Job not found')
    const outputs = await this.loadOutputs(jobId)
    return this.toDto(row, outputs)
  }

  async list(
    auth: AuthContext,
    query: {
      page?: number
      pageSize?: number
      module?: string
      feature?: string
      status?: string
    },
  ): Promise<Page<Job>> {
    const page = Math.max(1, query.page ?? 1)
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 20))

    const rows = await this.db
      .select()
      .from(jobs)
      .where(eq(jobs.orgId, auth.orgId))
      .orderBy(desc(jobs.createdAt))

    let filtered = rows.filter((r) => r.projectId === auth.projectId)
    if (query.module) filtered = filtered.filter((r) => r.module === query.module)
    if (query.feature)
      filtered = filtered.filter((r) => r.feature === query.feature)
    if (query.status) {
      const statuses = query.status.split(',').map((s) => s.trim())
      filtered = filtered.filter((r) => statuses.includes(r.status))
    }

    const total = filtered.length
    const slice = filtered.slice((page - 1) * pageSize, page * pageSize)
    const items: Job[] = []
    for (const row of slice) {
      const outputs = await this.loadOutputs(row.id)
      items.push(this.toDto(row, outputs))
    }
    return { items, page, pageSize, total, nextCursor: null }
  }

  private async loadOutputs(jobId: string): Promise<JobOutput[]> {
    const rows = await this.db
      .select()
      .from(jobOutputs)
      .where(eq(jobOutputs.jobId, jobId))
    const out: JobOutput[] = []
    for (const o of rows) {
      let url = o.url ?? undefined
      if (this.resolveOutputUrl) {
        url = await this.resolveOutputUrl(o.objectKey, o.url)
      } else if (o.objectKey && !url) {
        url = undefined
      }
      out.push({
        id: o.id,
        kind: o.kind as JobOutput['kind'],
        url,
        mimeType: o.mimeType ?? undefined,
        width: o.width ?? undefined,
        height: o.height ?? undefined,
        durationMs: o.durationMs ?? undefined,
        meta: o.meta ?? undefined,
      })
    }
    return out
  }

  private toDto(
    row: typeof jobs.$inferSelect,
    outputs: JobOutput[],
  ): Job {
    return {
      id: row.id,
      module: row.module as Job['module'],
      feature: row.feature,
      status: row.status as JobStatus,
      progress: row.progress,
      costPoints: row.costPoints,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      input: row.input,
      outputs,
      errorMessage: row.errorMessage,
    }
  }
}

export function createJobQueue(redisUrl: string): Queue<JobQueuePayload> {
  return new Queue<JobQueuePayload>(JOB_QUEUE_NAME, {
    connection: { url: redisUrl, maxRetriesPerRequest: null },
  })
}
