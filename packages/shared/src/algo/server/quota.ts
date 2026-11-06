import { VertexErrorCode } from '../../api/errors.js'

export type QuotaSnapshot = {
  /** Remaining points (integer). */
  pointsBalance: number
  /** Optional concurrent active job cap. */
  maxActiveJobs?: number
  activeJobCount?: number
}

export type QuotaPrecheckRequest = {
  /** Estimated integer point cost for the operation. */
  costPoints: number
  /** When true, also enforce maxActiveJobs. */
  checkActiveJobs?: boolean
}

export type QuotaPrecheckResult =
  | { ok: true }
  | {
      ok: false
      code: typeof VertexErrorCode.QUOTA
      message: string
      details: {
        pointsBalance: number
        costPoints: number
        activeJobCount?: number
        maxActiveJobs?: number
      }
    }

/**
 * Server-side quota precheck before creating jobs / charging points.
 */
export function quotaPrecheck(
  snapshot: QuotaSnapshot,
  request: QuotaPrecheckRequest,
): QuotaPrecheckResult {
  const cost = Math.max(0, Math.floor(request.costPoints))

  if (snapshot.pointsBalance < cost) {
    return {
      ok: false,
      code: VertexErrorCode.QUOTA,
      message: '积分不足',
      details: {
        pointsBalance: snapshot.pointsBalance,
        costPoints: cost,
      },
    }
  }

  if (
    request.checkActiveJobs &&
    snapshot.maxActiveJobs != null &&
    snapshot.activeJobCount != null &&
    snapshot.activeJobCount >= snapshot.maxActiveJobs
  ) {
    return {
      ok: false,
      code: VertexErrorCode.QUOTA,
      message: '进行中任务已达上限',
      details: {
        pointsBalance: snapshot.pointsBalance,
        costPoints: cost,
        activeJobCount: snapshot.activeJobCount,
        maxActiveJobs: snapshot.maxActiveJobs,
      },
    }
  }

  return { ok: true }
}
