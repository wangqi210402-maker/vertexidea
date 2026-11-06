import { http } from 'msw'
import {
  ApiPath,
  isModuleId,
  normalizePageQuery,
  type CreateJobRequest,
  type Job,
  type JobStatus,
} from '@vertexidea/shared'
import {
  aggregateJobProgress,
  paginate,
  quotaPrecheck,
  searchRank,
} from '@vertexidea/shared/algo/server'
import {
  getIdempotencyKey,
  requireAuth,
  requireWriteAuth,
} from '../http/auth-guard.js'
import { rememberIdempotent, replayIdempotent } from '../http/idempotent.js'
import { mswPath } from '../http/paths.js'
import {
  jsonSuccess,
  notFound,
  quotaError,
  validation,
} from '../http/response.js'
import { mockDb } from '../store/db.js'

const CREATE_ROUTE = 'POST /jobs'
const DEFAULT_JOB_COST = 30
const MAX_ACTIVE_JOBS = 10

function estimateCost(req: CreateJobRequest): number {
  if (req.module === 'videogen') return 80
  if (req.feature === 'bg-replace') return 40
  if (req.feature === 'product-set') return 50
  return DEFAULT_JOB_COST
}

export const jobHandlers = [
  http.get(mswPath(ApiPath.jobs), ({ request }) => {
    const auth = requireAuth(request)
    if (!auth.ok) return auth.response

    const url = new URL(request.url)
    const q = url.searchParams.get('q') ?? ''
    const moduleFilter = url.searchParams.get('module')
    const featureFilter = url.searchParams.get('feature')
    const statusParam = url.searchParams.get('status')
    const { page, pageSize } = normalizePageQuery({
      page: Number(url.searchParams.get('page') ?? undefined) || undefined,
      pageSize: Number(url.searchParams.get('pageSize') ?? undefined) || undefined,
    })

    const hits = searchRank(mockDb.jobIndex, q, { limit: 500 })
    let items = hits.map((h) => h.entity.job)

    if (moduleFilter) {
      items = items.filter((j) => j.module === moduleFilter)
    }
    if (featureFilter) {
      items = items.filter((j) => j.feature === featureFilter)
    }
    if (statusParam) {
      const statuses = statusParam.split(',').map((s) => s.trim()) as JobStatus[]
      items = items.filter((j) => statuses.includes(j.status))
    }

    void aggregateJobProgress(items)

    return jsonSuccess(paginate(items, { page, pageSize }))
  }),

  http.get(mswPath(ApiPath.job(':id')), ({ request, params }) => {
    const auth = requireAuth(request)
    if (!auth.ok) return auth.response

    const id = String(params.id ?? '')
    const job = mockDb.jobs.find((j) => j.id === id)
    if (!job) return notFound('任务不存在')
    return jsonSuccess(job)
  }),

  http.post(mswPath(ApiPath.jobs), async ({ request }) => {
    const auth = requireWriteAuth(request)
    if (!auth.ok) return auth.response

    const idemKey = getIdempotencyKey(request)
    if (!idemKey) return validation('缺少 Idempotency-Key')

    const replay = replayIdempotent(auth.session.userId, CREATE_ROUTE, idemKey)
    if (replay) return replay

    let body: CreateJobRequest
    try {
      body = (await request.json()) as CreateJobRequest
    } catch {
      return validation('请求体无效')
    }

    if (!body.module || !isModuleId(body.module)) {
      return validation('module 无效')
    }
    if (!body.feature || typeof body.feature !== 'string') {
      return validation('feature 必填')
    }

    const user = mockDb.getUser(auth.session.userId)
    if (!user) return notFound('用户不存在')

    const costPoints = estimateCost(body)
    const progress = aggregateJobProgress(mockDb.jobs)
    const precheck = quotaPrecheck(
      {
        pointsBalance: user.pointsBalance,
        maxActiveJobs: MAX_ACTIVE_JOBS,
        activeJobCount: progress.activeCount,
      },
      { costPoints, checkActiveJobs: true },
    )

    if (!precheck.ok) {
      return rememberIdempotent(
        auth.session.userId,
        CREATE_ROUTE,
        idemKey,
        quotaError(precheck.message, precheck.details),
      )
    }

    const now = new Date().toISOString()
    const job: Job = {
      id: mockDb.nextId('job'),
      module: body.module,
      feature: body.feature,
      status: 'queued',
      progress: 0,
      costPoints,
      createdAt: now,
      updatedAt: now,
      input: body.input ?? {},
      outputs: [],
    }

    mockDb.upsertJob(job)
    mockDb.debitPoints(
      auth.session.userId,
      costPoints,
      `任务扣费 ${body.module}/${body.feature}`,
      job.id,
    )

    return rememberIdempotent(
      auth.session.userId,
      CREATE_ROUTE,
      idemKey,
      jsonSuccess(job),
    )
  }),
]
