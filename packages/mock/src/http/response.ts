import { HttpResponse } from 'msw'
import {
  apiError,
  apiSuccess,
  httpStatusForCode,
  VertexErrorCode,
  type ApiError,
  type ApiSuccess,
} from '@vertexidea/shared'

let requestSeq = 0

export function nextRequestId(): string {
  requestSeq += 1
  return `mock-req-${requestSeq.toString(36)}`
}

export function resetRequestIdCounter(): void {
  requestSeq = 0
}

export function jsonSuccess<T>(data: T, init?: { status?: number; requestId?: string }) {
  const requestId = init?.requestId ?? nextRequestId()
  const body: ApiSuccess<T> = apiSuccess(data, { requestId })
  return HttpResponse.json(body, {
    status: init?.status ?? 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

export function jsonError(
  code: string,
  message: string,
  details?: unknown,
  init?: { status?: number; requestId?: string },
) {
  const requestId = init?.requestId ?? nextRequestId()
  const status = init?.status ?? httpStatusForCode(code)
  const body: ApiError = apiError(code, message, details, { requestId })
  return HttpResponse.json(body, {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

export function unauthorized(message = '未登录或令牌无效') {
  return jsonError(VertexErrorCode.UNAUTHORIZED, message)
}

export function forbidden(message = '无权限执行此操作') {
  return jsonError(VertexErrorCode.FORBIDDEN, message)
}

export function validation(message: string, details?: unknown) {
  return jsonError(VertexErrorCode.VALIDATION, message, details)
}

export function notFound(message = '资源不存在') {
  return jsonError(VertexErrorCode.NOT_FOUND, message)
}

export function idempotencyConflict(message = '幂等键冲突') {
  return jsonError(VertexErrorCode.IDEMPOTENCY, message)
}

export function quotaError(
  message: string,
  details: {
    pointsBalance: number
    costPoints: number
    activeJobCount?: number
    maxActiveJobs?: number
  },
) {
  return jsonError(VertexErrorCode.QUOTA, message, details)
}
