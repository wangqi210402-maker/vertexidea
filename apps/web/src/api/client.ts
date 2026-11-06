import {
  VertexErrorCode,
  buildAuthHeaders,
  isApiSuccess,
  type ApiResponse,
} from '@vertexidea/shared'

export class ApiClientError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiClientError'
    this.status = status
    this.code = code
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
  }

  const response = await fetch(path, { ...init, headers })
  let body: ApiResponse<T>
  try {
    body = (await response.json()) as ApiResponse<T>
  } catch {
    throw new ApiClientError(
      response.status,
      VertexErrorCode.INTERNAL,
      '响应无法解析',
    )
  }

  if (response.status === 401) {
    const message = isApiSuccess(body) ? '未登录或令牌无效' : body.error.message
    throw new ApiClientError(401, VertexErrorCode.UNAUTHORIZED, message)
  }

  if (!isApiSuccess(body)) {
    if (body.error.code === VertexErrorCode.UNAUTHORIZED) {
      throw new ApiClientError(401, VertexErrorCode.UNAUTHORIZED, body.error.message)
    }
    throw new ApiClientError(response.status, body.error.code, body.error.message)
  }

  return body.data
}
