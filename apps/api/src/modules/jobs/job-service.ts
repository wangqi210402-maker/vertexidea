import { Queue } from 'bullmq'
import { eq, desc, and } from 'drizzle-orm'
import { jobs, jobOutputs } from '@vertexidea/db'
import {
  EFFECT_STILL_SWAP_MODEL_KEY,
  getVertexProductForJob,
  isModuleId,
  normalizeJobCreateInput,
  parseEffectgenJobInput,
  parseVideogenJobInput,
  resolveExpectedOutputCount,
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
import {
  HotResource,
  isCacheableId,
  type ReadCache,
} from '../../infra/read-cache.js'
import { markInflight } from './inflight.js'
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
  // effectgen / vertex products must not use this path — product_prices only.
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
  /** Vertex product per-call quote (product_prices). */
  quoteProduct?(code: string): Promise<number | null>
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
    private readonly hot: ReadCache,
    private readonly signedTtlSec: number,
    private readonly resolveOutputUrl?: (
      objectKey: string | null,
      fallbackUrl: string | null,
    ) => Promise<string | undefined>,
    private readonly pricing?: JobPricingPort,
    private readonly channels?: JobChannelPort,
  ) {}

  private hotRead<T>(
    auth: AuthContext,
    variant: unknown,
    load: () => Promise<T>,
    negative = false,
  ): Promise<T> {
    return this.hot.read({
      orgId: auth.orgId,
      projectId: auth.projectId,
      userId: auth.userId,
      resource: HotResource.jobs,
      variant,
      signedTtlSec: this.signedTtlSec,
      negative,
      load,
    })
  }

  private dropHot(auth: AuthContext): Promise<void> {
    return this.hot.invalidateMany(
      { orgId: auth.orgId, projectId: auth.projectId },
      [HotResource.jobs, HotResource.workbench],
    )
  }

  // resolveOutputUrl: prefer live signed URL from objectKey; fall back to stored url

  async resolveCostPoints(body: CreateJobRequest): Promise<number> {
    const product = getVertexProductForJob(body.module, body.feature)
    if (product?.billMode === 'product') {
      if (!this.pricing?.quoteProduct) {
        throw AppError.internal('产品定价服务未配置')
      }
      const points = await this.pricing.quoteProduct(product.code)
      if (points == null) {
        throw AppError.validation(
          `产品「${product.displayName}」未配置按次积分或已停用（管理后台 → 顶点创想）`,
        )
      }
      // Hard rule: never fall through to model_prices / upstream for product workflows.
      return points
    }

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

    // effectgen / videogen: validate shape before debit/enqueue.
    // Recognition / reverse must NOT run here — worker only.
    let rawInput: unknown = body.input ?? {}
    if (body.module === 'effectgen') {
      try {
        const parsed = parseEffectgenJobInput({
          ...(typeof body.input === 'object' && body.input && !Array.isArray(body.input)
            ? (body.input as Record<string, unknown>)
            : {}),
          feature: body.feature,
        })
        if ((parsed.feature ?? body.feature) === 'boots') {
          throw AppError.validation(
            'effectgen feature=boots 尚未启用（本期仅 stub 槽位；请使用 feature=effect）',
          )
        }
        // Default image route for pricing / channel gate (no DeepSeek at create).
        rawInput = {
          ...parsed,
          channelId: parsed.channelId ?? parsed.providerKey ?? 'apimart',
          modelKey: parsed.modelKey ?? EFFECT_STILL_SWAP_MODEL_KEY,
        }
      } catch (err) {
        if (err instanceof AppError) throw err
        throw AppError.validation(
          err instanceof Error ? err.message : 'effectgen input invalid',
        )
      }
    }
    if (body.module === 'videogen') {
      try {
        const parsed = parseVideogenJobInput({
          ...(typeof body.input === 'object' &&
          body.input &&
          !Array.isArray(body.input)
            ? (body.input as Record<string, unknown>)
            : {}),
        })
        rawInput = parsed
      } catch (err) {
        if (err instanceof AppError) throw err
        throw AppError.validation(
          err instanceof Error ? err.message : 'videogen input invalid',
        )
      }
    }

    // Single source of truth for output cardinality (Phase A ⇒ clamp to 1).
    const { input: normalizedInput, expectedOutputCount } =
      normalizeJobCreateInput({
        module: body.module,
        feature: body.feature,
        input: rawInput,
      })

    const input = normalizedInput as {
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

    const costPoints = await this.resolveCostPoints({
      ...body,
      input: normalizedInput,
    })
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
        input: normalizedInput,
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
          input: normalizedInput,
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

    await this.dropHot(auth)
    try {
      await markInflight(this.redis, id)
    } catch (err) {
      console.error(`[jobs] inflight add ${id}`, err)
    }

    return {
      id,
      module: body.module,
      feature: body.feature,
      status: 'queued',
      progress: 0,
      costPoints,
      expectedOutputCount,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      input: normalizedInput,
      outputs: [],
    }
  }

  async get(auth: AuthContext, jobId: string): Promise<Job> {
    if (!isCacheableId(jobId)) throw AppError.validation('invalid id')
    const job = await this.hotRead<Job | null>(
      auth,
      { op: 'get', id: jobId },
      () => this.loadJobUncached(auth, jobId),
      true,
    )
    if (!job) throw AppError.notFound('Job not found')
    return job
  }

  /** Cold load. Does not read or write the hot cache. */
  async loadJobUncached(
    auth: AuthContext,
    jobId: string,
  ): Promise<Job | null> {
    const [row] = await this.db
      .select()
      .from(jobs)
      .where(
        and(
          eq(jobs.id, jobId),
          eq(jobs.orgId, auth.orgId),
          eq(jobs.projectId, auth.projectId),
        ),
      )
      .limit(1)
    if (!row) return null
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
      q?: string
    },
  ): Promise<Page<Job>> {
    return this.hotRead(
      auth,
      {
        op: 'list',
        page: Math.max(1, query.page ?? 1),
        pageSize: Math.min(100, Math.max(1, query.pageSize ?? 20)),
        module: query.module ?? '',
        feature: query.feature ?? '',
        status: query.status ?? '',
        q: query.q?.trim() ?? '',
      },
      () => this.listCold(auth, query),
    )
  }

  private async listCold(
    auth: AuthContext,
    query: {
      page?: number
      pageSize?: number
      module?: string
      feature?: string
      status?: string
      q?: string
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
    if (query.q?.trim()) {
      const needle = query.q.trim().toLowerCase()
      filtered = filtered.filter(
        (r) =>
          r.id.toLowerCase().includes(needle) ||
          r.module.toLowerCase().includes(needle) ||
          r.feature.toLowerCase().includes(needle),
      )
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
      let thumbUrl: string | undefined
      if (this.resolveOutputUrl && o.thumbObjectKey) {
        thumbUrl =
          (await this.resolveOutputUrl(o.thumbObjectKey, null)) ?? undefined
      }
      if (!thumbUrl) thumbUrl = url
      out.push({
        id: o.id,
        kind: o.kind as JobOutput['kind'],
        url,
        thumbUrl,
        objectKey: o.objectKey,
        thumbObjectKey: o.thumbObjectKey,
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
    const expectedOutputCount = resolveExpectedOutputCount({
      module: row.module,
      feature: row.feature,
      input: row.input,
    })
    return {
      id: row.id,
      module: row.module as Job['module'],
      feature: row.feature,
      status: row.status as JobStatus,
      progress: row.progress,
      costPoints: row.costPoints,
      expectedOutputCount,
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
