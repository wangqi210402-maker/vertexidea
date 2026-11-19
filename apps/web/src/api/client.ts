import {
  VertexErrorCode,
  AuthHeader,
  buildAuthHeaders,
  isApiSuccess,
  type ApiResponse,
} from '@vertexidea/shared'

export class ApiClientError extends Error {
  readonly status: number
  readonly code: string
  readonly details?: unknown

  constructor(
    status: number,
    code: string,
    message: string,
    details?: unknown,
  ) {
    super(message)
    this.name = 'ApiClientError'
    this.status = status
    this.code = code
    this.details = details
  }

  get isUnauthorized(): boolean {
    return (
      this.status === 401 || this.code === VertexErrorCode.UNAUTHORIZED
    )
  }
}

export type ApiFetchOptions = Omit<RequestInit, 'headers'> & {
  token?: string | null
  idempotencyKey?: string
  headers?: HeadersInit
}

function readApiError(body: unknown): {
  code: string
  message: string
  details?: unknown
} {
  if (body && typeof body === 'object') {
    const record = body as {
      message?: unknown
      error?: { code?: unknown; message?: unknown; details?: unknown } | string
    }
    if (record.error && typeof record.error === 'object') {
      const code =
        typeof record.error.code === 'string'
          ? record.error.code
          : VertexErrorCode.INTERNAL
      const message =
        typeof record.error.message === 'string' && record.error.message
          ? record.error.message
          : '请求失败'
      return { code, message, details: record.error.details }
    }
    if (typeof record.message === 'string' && record.message) {
      return { code: VertexErrorCode.INTERNAL, message: record.message }
    }
  }
  return { code: VertexErrorCode.INTERNAL, message: '请求失败' }
}

export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {},
): Promise<T> {
  const { token, idempotencyKey, headers: extraHeaders, ...init } = options
  const headers = new Headers(extraHeaders)

  if (token) {
    const auth = buildAuthHeaders(token, {
      idempotencyKey,
      contentType:
        init.body != null && !headers.has('Content-Type')
          ? 'application/json'
          : undefined,
    })
    for (const [key, value] of Object.entries(auth)) {
      if (value) headers.set(key, value)
    }
  } else if (idempotencyKey) {
    headers.set(AuthHeader.IdempotencyKey, idempotencyKey)
  }

  const response = await fetch(path, { ...init, headers })
  let body: ApiResponse<T>
  try {
    body = (await response.json()) as ApiResponse<T>
  } catch {
    // 2xx/empty/HTML is a transport glitch, not a domain error. Status 0
    // is transient so read surfaces can re-fetch instead of sticking the banner.
    const status = response.status >= 400 ? response.status : 0
    throw new ApiClientError(
      status,
      VertexErrorCode.INTERNAL,
      '响应无法解析',
    )
  }

  if (response.status === 401) {
    const parsed = readApiError(body)
    throw new ApiClientError(
      401,
      VertexErrorCode.UNAUTHORIZED,
      isApiSuccess(body) ? '未登录或令牌无效' : parsed.message,
    )
  }

  if (!isApiSuccess(body)) {
    const parsed = readApiError(body)
    if (parsed.code === VertexErrorCode.UNAUTHORIZED) {
      throw new ApiClientError(401, VertexErrorCode.UNAUTHORIZED, parsed.message)
    }
    throw new ApiClientError(
      response.status,
      parsed.code,
      parsed.message,
      parsed.details,
    )
  }

  return body.data
}
