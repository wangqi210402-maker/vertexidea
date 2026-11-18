import { Queue } from 'bullmq'
import {
  fanoutChildIdGroups,
  fanoutDispatchBullId,
} from './lifecycle/fanout-presence.js'
import { eq, desc, and, isNull, asc, inArray } from 'drizzle-orm'
import { jobs, jobOutputs } from '@vertexidea/db'
import {
  EFFECT_STILL_SWAP_MODEL_KEY,
  getVertexProductForJob,
  VERTEX_BUYER_SHOW_CODE,
  VERTEX_MODEL_STUDIO_CODE,
  VERTEX_MODEL_WHITE_CODE,
  VERTEX_REPLACE_CODE,
  VERTEX_WHITE_BG_CODE,
  assertCreativeInputImageBudget,
  assertCreativeVideogenImageBudget,
  creativeBillableCount,
  creativeRefMax,
  creativeVideogenRefMax,
  effectReplaceBillableCount,
  MODEL_STUDIO_IMAGE_MODEL_KEY,
  buyerShowBillableCount,
  modelStudioBillableCount,
  modelWhiteBillablePoseCount,
  whiteBgBillableAngleCount,
  isModuleId,
  JOB_BATCH_MAX_UNITS,
  JobRole,
  normalizeJobCreateInput,
  parseBuyerShowJobInput,
  parseCreativeImagegenJobInput,
  parseCreativeVideogenJobInput,
  parseEffectgenJobInput,
  parseImageCapabilities,
  parseVideoCapabilities,
  parseModelStudioJobInput,
  parseModelWhiteJobInput,
  parseWhiteBgJobInput,
  parseVideogenJobInput,
  mergeSourceLabels,
  primaryUnitOutput,
  resolveExpectedOutputCount,
  resolveVideogenReferenceDurationSec,
  type ChannelQuoteInput,
  type CreateJobBatchRequest,
  type CreateJobRequest,
  type Job,
  type JobOutput,
  type JobStatus,
  type JobTask,
  type JobTaskState,
  type JobUnitSummary,
  type Page,
  JobTimelinePhase,
  JobTimelineStep,
} from '@vertexidea/shared'
import { resolvePersistedOutputUrls } from './resolve-persisted-output-urls.js'
import type { Db } from '../../infra/pg.js'
import { newId } from '../../infra/ids.js'
import { AppError } from '../../http/errors.js'
import { reserveQuota } from '../../infra/quota.js'
import {
  HotResource,
  isCacheableId,
  type ReadCache,
} from '../../infra/read-cache.js'
import {
  markQueued,
  overlayJobLive,
  rememberTimeline,
} from './lifecycle/index.js'
import type { Redis } from 'ioredis'
import type { AuthContext } from '../identity/auth-service.js'
import type { WalletService } from '../billing/wallet-service.js'

/** BullMQ ≥5 rejects `:` in queue names. */
export const JOB_QUEUE_NAME = 'queue-jobs'

export type WhiteBgQueueStep =
  | { phase: 'recognize' }
  | { phase: 'angle'; angle: string; round: number }

export type ModelWhiteQueueStep =
  | { phase: 'recognize' }
  | { phase: 'pose'; pose: string }

export type ModelStudioQueueStep =
  | { phase: 'recognize' }
  | { phase: 'still'; index: number }

export type BuyerShowQueueStep =
  | { phase: 'recognize' }
  | { phase: 'shot'; shot: string }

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
  /**
   * White-bg only. Absent on messages already queued before fan-out:
   * those still run the whole set inside one worker call.
   */
  whiteBg?: WhiteBgQueueStep
  /**
   * Model-white only. Absent messages still run both poses inside one worker call.
   */
  modelWhite?: ModelWhiteQueueStep
  /**
   * Model-studio only. Absent messages still run the whole set inside one worker call.
   */
  modelStudio?: ModelStudioQueueStep
  /**
   * Buyer-show only. Absent messages still run the whole set inside one worker call.
   */
  buyerShow?: BuyerShowQueueStep
}

const DEFAULT_JOB_COST = 30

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
  quoteChannel(input: ChannelQuoteInput): Promise<number>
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
  resolveExecuteModel(opts: {
    channelId: string
    modelId?: string
    modelKey?: string
  }): Promise<{
    channelId: string
    modelId: string
    modelKey: string
    capabilities: Record<string, unknown>
  }>
}

function readString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed || undefined
}

function readChannelQuote(body: CreateJobRequest): ChannelQuoteInput {
  const input = (body.input ?? {}) as Record<string, unknown>
  const modelId = readString(input.modelId)
  const modelKey = readString(input.modelKey)
  const channelId = readString(input.channelId) ?? readString(input.providerKey)
  const resolution = readString(input.resolution)
  const count = typeof input.count === 'number' ? input.count : undefined
  let durationSec: number | undefined
  if (body.module === 'videogen') {
    const measured = input.referenceDurationMs
    if (typeof measured === 'number' && Number.isFinite(measured) && measured > 0) {
      durationSec = resolveVideogenReferenceDurationSec(measured / 1000)
    } else if (input.duration === -1) {
      durationSec = -1
    } else if (
      typeof input.duration === 'number' &&
      Number.isFinite(input.duration) &&
      input.duration > 0
    ) {
      durationSec = resolveVideogenReferenceDurationSec(input.duration)
    }
  }
  return { modelId, modelKey, channelId, resolution, durationSec, count }
}

function namesChannelModel(quote: ChannelQuoteInput): boolean {
  return Boolean(quote.modelId || (quote.channelId && quote.modelKey))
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

  // resolveOutputUrl: sign objectKey for product display (never upstream temps)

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
      // 白底图单价是每个角度；一次提交按勾选角度数计。
      if (product.code === VERTEX_WHITE_BG_CODE) {
        return points * whiteBgBillableAngleCount(body.input)
      }
      if (product.code === VERTEX_MODEL_WHITE_CODE) {
        return points * modelWhiteBillablePoseCount(body.input)
      }
      if (product.code === VERTEX_BUYER_SHOW_CODE) {
        return points * buyerShowBillableCount(body.input)
      }
      if (product.code === VERTEX_MODEL_STUDIO_CODE) {
        return points * modelStudioBillableCount(body.input)
      }
      if (product.code === VERTEX_REPLACE_CODE) {
        return points * effectReplaceBillableCount(body.input)
      }
      return points
    }

    const quote = readChannelQuote(body)
    if (body.module === 'imagegen' && body.feature === 'creative') {
      quote.count = creativeBillableCount(body.input)
    }
    if (!namesChannelModel(quote)) {
      const units =
        body.module === 'imagegen' && body.feature === 'creative'
          ? creativeBillableCount(body.input)
          : 1
      return estimateCostFallback(body) * units
    }
    if (!this.pricing) throw AppError.internal('定价服务未配置')
    return this.pricing.quoteChannel(quote)
  }

  async create(auth: AuthContext, body: CreateJobRequest): Promise<Job> {
    const prepared = await this.prepareUnitCreate(body)
    await this.wallet.syncRedis(auth.orgId)

    // Points only — excess jobs wait in BullMQ; worker concurrency is the execute throttle.
    const reserved = await reserveQuota(
      this.redis,
      auth.orgId,
      prepared.costPoints,
    )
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
        costPoints: prepared.costPoints,
        input: prepared.normalizedInput,
        providerKey: prepared.providerKey,
        providerRef: null,
        role: JobRole.Unit,
        parentId: null,
        unitIndex: null,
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
          input: prepared.normalizedInput,
          costPoints: prepared.costPoints,
          providerKey: prepared.providerKey,
          ...(body.module === 'effectgen' && body.feature === 'white-bg'
            ? { whiteBg: { phase: 'recognize' as const } }
            : {}),
          ...(body.module === 'effectgen' && body.feature === 'model-white'
            ? { modelWhite: { phase: 'recognize' as const } }
            : {}),
          ...(body.module === 'effectgen' && body.feature === 'buyer-show'
            ? { buyerShow: { phase: 'recognize' as const } }
            : {}),
          ...(body.module === 'effectgen' && body.feature === 'model-studio'
            ? { modelStudio: { phase: 'recognize' as const } }
            : {}),
        },
        {
          jobId: fanoutDispatchBullId(id, body.feature) ?? id,
          removeOnComplete: 1000,
          removeOnFail: 5000,
          attempts: 1,
        },
      )
    } catch (err) {
      await this.wallet.rollbackJobReserve({
        orgId: auth.orgId,
        cost: prepared.costPoints,
      })
      throw err
    }

    await this.dropHot(auth)
    try {
      await markQueued(this.redis, id)
      await rememberTimeline(this.db, {
        jobId: id,
        step: JobTimelineStep.Queued,
        phase: JobTimelinePhase.Succeeded,
        message: '任务进入队列',
      })
    } catch (err) {
      console.error(`[jobs] inflight add ${id}`, err)
    }

    return {
      id,
      module: body.module,
      feature: body.feature,
      status: 'queued',
      progress: 0,
      costPoints: prepared.costPoints,
      expectedOutputCount: prepared.expectedOutputCount,
      role: JobRole.Unit,
      parentId: null,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      input: prepared.normalizedInput,
      outputs: [],
    }
  }

  /**
   * Atomic batch: one parent (task-center row) + N unit children (upstream).
   * Reserves sum once; only children are enqueued.
   */
  async createBatch(
    auth: AuthContext,
    body: CreateJobBatchRequest,
  ): Promise<Job> {
    if (!body.module || !isModuleId(body.module)) {
      throw AppError.validation('模块无效')
    }
    if (!body.feature || typeof body.feature !== 'string') {
      throw AppError.validation('缺少功能标识')
    }
    if (!Array.isArray(body.items) || body.items.length < 1) {
      throw AppError.validation('条目须为非空数组')
    }
    if (body.items.length > JOB_BATCH_MAX_UNITS) {
      throw AppError.validation(
        `批次最多 ${JOB_BATCH_MAX_UNITS} 个单元，当前 ${body.items.length}`,
      )
    }

    const preparedUnits: Array<{
      normalizedInput: Record<string, unknown>
      expectedOutputCount: number
      costPoints: number
      providerKey: string | null
    }> = []

    for (let i = 0; i < body.items.length; i++) {
      const item = body.items[i]!
      try {
        preparedUnits.push(
          await this.prepareUnitCreate({
            module: body.module,
            feature: body.feature,
            input: item.input,
          }),
        )
      } catch (err) {
        if (err instanceof AppError) {
          throw AppError.validation(
            `批次第 ${i + 1} 项：${err.message}`,
            err.details,
          )
        }
        throw err
      }
    }

    const totalCost = preparedUnits.reduce((s, u) => s + u.costPoints, 0)
    await this.wallet.syncRedis(auth.orgId)
    const reserved = await reserveQuota(this.redis, auth.orgId, totalCost)
    if (!reserved.ok) {
      throw AppError.quota(reserved.message, reserved.details)
    }

    const now = new Date()
    const parentId = newId('job')
    const unitIds = preparedUnits.map(() => newId('job'))
    const sourceLabels = mergeSourceLabels(
      preparedUnits.map((unit) => unit.normalizedInput),
    )
    const parentInput: Record<string, unknown> = {
      batch: true,
      unitCount: preparedUnits.length,
      expectedOutputCount: preparedUnits.length,
      count: preparedUnits.length,
      ...(sourceLabels ? { sourceLabels } : {}),
      ...(body.meta && typeof body.meta === 'object' ? { meta: body.meta } : {}),
    }

    try {
      await this.db.transaction(async (tx) => {
        await tx.insert(jobs).values({
          id: parentId,
          orgId: auth.orgId,
          projectId: auth.projectId,
          userId: auth.userId,
          module: body.module,
          feature: body.feature,
          status: 'queued',
          progress: 0,
          costPoints: totalCost,
          input: parentInput,
          providerKey: preparedUnits[0]?.providerKey ?? null,
          providerRef: null,
          role: JobRole.Batch,
          parentId: null,
          unitIndex: null,
          createdAt: now,
          updatedAt: now,
        })

        await tx.insert(jobs).values(
          preparedUnits.map((u, i) => ({
            id: unitIds[i]!,
            orgId: auth.orgId,
            projectId: auth.projectId,
            userId: auth.userId,
            module: body.module,
            feature: body.feature,
            status: 'queued' as const,
            progress: 0,
            costPoints: u.costPoints,
            input: u.normalizedInput,
            providerKey: u.providerKey,
            providerRef: null,
            role: JobRole.Unit,
            parentId,
            unitIndex: i,
            createdAt: now,
            updatedAt: now,
          })),
        )
      })

      for (let i = 0; i < preparedUnits.length; i++) {
        const u = preparedUnits[i]!
        const id = unitIds[i]!
        await this.queue.add(
          'execute',
          {
            jobId: id,
            orgId: auth.orgId,
            projectId: auth.projectId,
            userId: auth.userId,
            module: body.module,
            feature: body.feature,
            input: u.normalizedInput,
            costPoints: u.costPoints,
            providerKey: u.providerKey,
          },
          {
            jobId: id,
            removeOnComplete: 1000,
            removeOnFail: 5000,
            attempts: 1,
          },
        )
        try {
          await markQueued(this.redis, id)
          await rememberTimeline(this.db, {
            jobId: id,
            step: JobTimelineStep.Queued,
            phase: JobTimelinePhase.Succeeded,
            message: '任务进入队列',
          })
        } catch (err) {
          console.error(`[jobs] inflight add ${id}`, err)
        }
      }
    } catch (err) {
      try {
        await this.db.delete(jobs).where(eq(jobs.id, parentId))
      } catch (delErr) {
        console.error(`[jobs] batch cleanup ${parentId}`, delErr)
      }
      await this.wallet.rollbackJobReserve({
        orgId: auth.orgId,
        cost: totalCost,
      })
      throw err
    }

    await this.dropHot(auth)

    const units: JobUnitSummary[] = unitIds.map((id, i) => ({
      id,
      index: i,
      status: 'queued',
      progress: 0,
      outputs: [],
      errorMessage: null,
    }))

    return {
      id: parentId,
      module: body.module,
      feature: body.feature,
      status: 'queued',
      progress: 0,
      costPoints: totalCost,
      expectedOutputCount: preparedUnits.length,
      role: JobRole.Batch,
      parentId: null,
      units,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      input: parentInput,
      outputs: [],
    }
  }

  /** Validate + price + channel-gate one executable unit (shared by create / createBatch). */
  private async prepareUnitCreate(body: CreateJobRequest): Promise<{
    normalizedInput: Record<string, unknown>
    expectedOutputCount: number
    costPoints: number
    providerKey: string | null
  }> {
    if (!body.module || !isModuleId(body.module)) {
      throw AppError.validation('模块无效')
    }
    if (!body.feature || typeof body.feature !== 'string') {
      throw AppError.validation('缺少功能标识')
    }
    if (body.module === 'imagegen' && body.feature === 'bg-replace') {
      throw AppError.validation('白底模特请提交 effectgen/model-white')
    }
    if (body.module === 'imagegen' && body.feature === 'buyer-show') {
      throw AppError.validation('买家秀请提交 effectgen/buyer-show')
    }

    // effectgen / videogen: validate shape before debit/enqueue.
    // Recognition / reverse must NOT run here — worker only.
    let rawInput: unknown = body.input ?? {}
    if (body.module === 'effectgen' && body.feature === 'model-white') {
      try {
        const parsed = parseModelWhiteJobInput({
          ...(typeof body.input === 'object' &&
          body.input &&
          !Array.isArray(body.input)
            ? (body.input as Record<string, unknown>)
            : {}),
          feature: 'model-white',
        })
        rawInput = {
          ...parsed,
          channelId: 'apimart',
          modelKey: EFFECT_STILL_SWAP_MODEL_KEY,
        }
      } catch (err) {
        if (err instanceof AppError) throw err
        throw AppError.validation(
          err instanceof Error ? err.message : '白底模特参数无效',
        )
      }
    } else if (body.module === 'effectgen' && body.feature === 'buyer-show') {
      try {
        const parsed = parseBuyerShowJobInput({
          ...(typeof body.input === 'object' &&
          body.input &&
          !Array.isArray(body.input)
            ? (body.input as Record<string, unknown>)
            : {}),
          feature: 'buyer-show',
        })
        rawInput = {
          ...parsed,
          channelId: 'apimart',
          modelKey: EFFECT_STILL_SWAP_MODEL_KEY,
        }
      } catch (err) {
        if (err instanceof AppError) throw err
        throw AppError.validation(
          err instanceof Error ? err.message : '买家秀参数无效',
        )
      }
    } else if (body.module === 'effectgen' && body.feature === 'model-studio') {
      try {
        const parsed = parseModelStudioJobInput({
          ...(typeof body.input === 'object' &&
          body.input &&
          !Array.isArray(body.input)
            ? (body.input as Record<string, unknown>)
            : {}),
          feature: 'model-studio',
        })
        rawInput = {
          ...parsed,
          channelId: 'apimart',
          modelKey: MODEL_STUDIO_IMAGE_MODEL_KEY,
        }
      } catch (err) {
        if (err instanceof AppError) throw err
        throw AppError.validation(
          err instanceof Error ? err.message : '虚拟模特参数无效',
        )
      }
    } else if (body.module === 'effectgen' && body.feature === 'white-bg') {
      try {
        const parsed = parseWhiteBgJobInput({
          ...(typeof body.input === 'object' &&
          body.input &&
          !Array.isArray(body.input)
            ? (body.input as Record<string, unknown>)
            : {}),
          feature: 'white-bg',
        })
        rawInput = {
          ...parsed,
          channelId: 'apimart',
          modelKey: EFFECT_STILL_SWAP_MODEL_KEY,
        }
      } catch (err) {
        if (err instanceof AppError) throw err
        throw AppError.validation(
          err instanceof Error ? err.message : '白底图参数无效',
        )
      }
    } else if (body.module === 'effectgen') {
      try {
        const parsed = parseEffectgenJobInput({
          ...(typeof body.input === 'object' &&
          body.input &&
          !Array.isArray(body.input)
            ? (body.input as Record<string, unknown>)
            : {}),
          feature: body.feature,
        })
        if ((parsed.feature ?? body.feature) === 'boots') {
          throw AppError.validation(
            'effectgen feature=boots 尚未启用（本期仅 stub 槽位；请使用 feature=effect）',
          )
        }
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
    if (body.module === 'videogen' && body.feature === 'creative') {
      try {
        const parsed = parseCreativeVideogenJobInput(rawInput)
        rawInput = parsed
      } catch (err) {
        if (err instanceof AppError) throw err
        throw AppError.validation(
          err instanceof Error ? err.message : '创意成片参数无效',
        )
      }
    } else if (body.module === 'videogen') {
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
    } else if (body.module === 'imagegen' && body.feature === 'creative') {
      try {
        const parsed = parseCreativeImagegenJobInput(rawInput)
        rawInput = parsed
      } catch (err) {
        if (err instanceof AppError) throw err
        throw AppError.validation(
          err instanceof Error ? err.message : 'creative imagegen input invalid',
        )
      }
    }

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
      refImageUrls?: string[]
    }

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
        if (
          body.module === 'imagegen' &&
          body.feature === 'creative' &&
          route.modelId
        ) {
          const executed = await this.channels.resolveExecuteModel({
            channelId: route.channelId,
            modelId: route.modelId,
          })
          const max = creativeRefMax(
            parseImageCapabilities(executed.capabilities),
          )
          try {
            assertCreativeInputImageBudget(input.refImageUrls ?? [], max)
          } catch (err) {
            throw AppError.validation(
              err instanceof Error ? err.message : '参考图超过模型上限',
            )
          }
        }
        if (
          body.module === 'videogen' &&
          body.feature === 'creative' &&
          route.modelId
        ) {
          const executed = await this.channels.resolveExecuteModel({
            channelId: route.channelId,
            modelId: route.modelId,
          })
          const max = creativeVideogenRefMax(
            parseVideoCapabilities(executed.capabilities),
          )
          try {
            assertCreativeVideogenImageBudget(input.refImageUrls ?? [], max)
          } catch (err) {
            throw AppError.validation(
              err instanceof Error ? err.message : '参考图超过模型上限',
            )
          }
        }
      }
    }

    const costPoints = await this.resolveCostPoints({
      ...body,
      input: normalizedInput,
    })

    return {
      normalizedInput,
      expectedOutputCount,
      costPoints,
      providerKey,
    }
  }

  async get(auth: AuthContext, jobId: string): Promise<Job> {
    if (!isCacheableId(jobId)) throw AppError.validation('无效的 ID')
    const job = await this.hotRead<Job | null>(
      auth,
      { op: 'get', id: jobId },
      () => this.loadJobUncached(auth, jobId),
      true,
    )
    if (!job) throw AppError.notFound('任务不存在')
    const [live] = await this.overlayLive([job])
    return live ?? job
  }

  /**
   * Progress for jobs Postgres still has open. Applied after the hot cache so
   * a progress tick does not force the next list back onto Postgres.
   */
  async overlayLive<T extends Job>(items: readonly T[]): Promise<T[]> {
    let live: T[]
    try {
      live = await overlayJobLive(this.redis, items)
    } catch (err) {
      console.error('[jobs] live overlay', err)
      live = [...items]
    }
    try {
      return await this.overlayFanoutTasks(live)
    } catch (err) {
      console.error('[jobs] fanout task overlay', err)
      return live
    }
  }

  /** Queue message state for each fan-out still. Not cached with the Postgres page. */
  private async overlayFanoutTasks<T extends Job>(items: readonly T[]): Promise<T[]> {
    const out: T[] = []
    for (const job of items) {
      if (job.status !== 'queued' && job.status !== 'running') {
        out.push(job)
        continue
      }
      const groups = fanoutChildIdGroups(job.feature, job.id, job.input)
      if (groups.length === 0) {
        out.push(job)
        continue
      }
      const tasks: JobTask[] = []
      for (let index = 0; index < groups.length; index++) {
        tasks.push({
          index,
          state: await this.fanoutTaskState(groups[index] ?? []),
        })
      }
      out.push({ ...job, tasks })
    }
    return out
  }

  private async fanoutTaskState(ids: readonly string[]): Promise<JobTaskState> {
    for (const id of ids) {
      const bull = await this.queue.getJob(id)
      if (!bull) continue
      const state = await bull.getState()
      if (state === 'active') return 'active'
      if (state === 'completed') return 'completed'
      if (state === 'failed') return 'failed'
      return 'waiting'
    }
    return 'waiting'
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
    const units =
      row.role === JobRole.Batch
        ? await this.loadUnitSummaries(row.id)
        : undefined
    return this.toDto(row, outputs, units)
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
    const page = await this.hotRead(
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
    // The cached page is the Postgres snapshot. Live progress is applied on
    // the way out, so a progress tick does not drop this cache. In-flight
    // rows stay `queued` until the terminal write.
    return { ...page, items: await this.overlayLive(page.items) }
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
      .where(and(eq(jobs.orgId, auth.orgId), isNull(jobs.parentId)))
      .orderBy(desc(jobs.createdAt))

    // Roots only (batch parents + standalone units). Children live under parent.units.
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
    const batchIds = slice
      .filter((r) => r.role === JobRole.Batch)
      .map((r) => r.id)
    const unitsByParent =
      batchIds.length > 0
        ? await this.loadUnitSummariesForParents(batchIds)
        : new Map<string, JobUnitSummary[]>()

    const items: Job[] = []
    for (const row of slice) {
      const outputs =
        row.role === JobRole.Batch
          ? flattenUnitOutputs(unitsByParent.get(row.id) ?? [])
          : await this.loadOutputs(row.id)
      items.push(
        this.toDto(
          row,
          outputs,
          row.role === JobRole.Batch ? unitsByParent.get(row.id) ?? [] : undefined,
        ),
      )
    }
    return { items, page, pageSize, total, nextCursor: null }
  }

  private async loadOutputs(jobId: string): Promise<JobOutput[]> {
    const rows = await this.db
      .select()
      .from(jobOutputs)
      .where(eq(jobOutputs.jobId, jobId))
    return this.mapOutputRows(rows)
  }

  private async mapOutputRows(
    rows: Array<typeof jobOutputs.$inferSelect>,
  ): Promise<JobOutput[]> {
    const out: JobOutput[] = []
    for (const o of rows) {
      let signedOriginal: string | undefined
      let signedThumb: string | undefined
      if (this.resolveOutputUrl) {
        if (o.objectKey) {
          // Pass null fallback: product display must not revive upstream tmp URLs.
          signedOriginal = await this.resolveOutputUrl(o.objectKey, null)
        }
        if (o.thumbObjectKey) {
          signedThumb = await this.resolveOutputUrl(o.thumbObjectKey, null)
        }
      }
      const { url, thumbUrl } = resolvePersistedOutputUrls({
        objectKey: o.objectKey,
        thumbObjectKey: o.thumbObjectKey,
        signedOriginal,
        signedThumb,
      })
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

  private async loadUnitSummaries(parentId: string): Promise<JobUnitSummary[]> {
    const map = await this.loadUnitSummariesForParents([parentId])
    return map.get(parentId) ?? []
  }

  private async loadUnitSummariesForParents(
    parentIds: string[],
  ): Promise<Map<string, JobUnitSummary[]>> {
    const result = new Map<string, JobUnitSummary[]>()
    if (parentIds.length < 1) return result

    const childRows = await this.db
      .select()
      .from(jobs)
      .where(inArray(jobs.parentId, parentIds))
      .orderBy(asc(jobs.unitIndex))

    const childIds = childRows.map((r) => r.id)
    const outputsByJob = new Map<string, JobOutput[]>()
    if (childIds.length > 0) {
      const outputRows = await this.db
        .select()
        .from(jobOutputs)
        .where(inArray(jobOutputs.jobId, childIds))
      const grouped = new Map<string, Array<typeof jobOutputs.$inferSelect>>()
      for (const o of outputRows) {
        const list = grouped.get(o.jobId) ?? []
        list.push(o)
        grouped.set(o.jobId, list)
      }
      for (const [jobId, rows] of grouped) {
        outputsByJob.set(jobId, await this.mapOutputRows(rows))
      }
    }

    for (const id of parentIds) result.set(id, [])
    for (const child of childRows) {
      if (!child.parentId) continue
      const list = result.get(child.parentId) ?? []
      list.push({
        id: child.id,
        index: child.unitIndex ?? list.length,
        status: child.status as JobStatus,
        progress: child.progress,
        outputs: outputsByJob.get(child.id) ?? [],
        errorMessage: child.errorMessage,
      })
      result.set(child.parentId, list)
    }
    return result
  }

  private toDto(
    row: typeof jobs.$inferSelect,
    outputs: JobOutput[],
    units?: JobUnitSummary[],
  ): Job {
    const role =
      row.role === JobRole.Batch ? JobRole.Batch : JobRole.Unit
    const expectedOutputCount =
      role === JobRole.Batch
        ? batchExpectedCount(row.input, units?.length)
        : resolveExpectedOutputCount({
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
      role,
      parentId: row.parentId ?? null,
      ...(units ? { units } : {}),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      input: row.input,
      outputs,
      errorMessage: row.errorMessage,
    }
  }
}

function batchExpectedCount(
  input: unknown,
  unitLen?: number,
): number {
  if (typeof unitLen === 'number' && unitLen >= 1) return unitLen
  const bag =
    input && typeof input === 'object' && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {}
  const raw = bag.expectedOutputCount ?? bag.unitCount ?? bag.count
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 1) {
    return Math.min(JOB_BATCH_MAX_UNITS, Math.trunc(raw))
  }
  return 1
}

function flattenUnitOutputs(units: JobUnitSummary[]): JobOutput[] {
  const out: JobOutput[] = []
  for (const u of units) {
    const primary = primaryUnitOutput(u.outputs)
    if (primary) out.push(primary)
  }
  return out
}

export function createJobQueue(redisUrl: string): Queue<JobQueuePayload> {
  return new Queue<JobQueuePayload>(JOB_QUEUE_NAME, {
    connection: { url: redisUrl, maxRetriesPerRequest: null },
  })
}
