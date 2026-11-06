/** Unified success envelope for `/api/v0` responses. */
export type ApiSuccess<T> = {
  ok: true
  data: T
  meta?: {
    requestId: string
    traceId?: string
  }
}

/** Unified error envelope. `error.message` is safe to show or map in UI. */
export type ApiError = {
  ok: false
  error: {
    code: string
    message: string
    details?: unknown
  }
  meta?: {
    requestId: string
  }
}

export type ApiResponse<T> = ApiSuccess<T> | ApiError

export function isApiSuccess<T>(res: ApiResponse<T>): res is ApiSuccess<T> {
  return res.ok === true
}

export function isApiError(res: ApiResponse<unknown>): res is ApiError {
  return res.ok === false
}

export function apiSuccess<T>(
  data: T,
  meta?: ApiSuccess<T>['meta'],
): ApiSuccess<T> {
  return meta ? { ok: true, data, meta } : { ok: true, data }
}

export function apiError(
  code: string,
  message: string,
  details?: unknown,
  meta?: ApiError['meta'],
): ApiError {
  const error: ApiError['error'] = { code, message }
  if (details !== undefined) error.details = details
  return meta ? { ok: false, error, meta } : { ok: false, error }
}
