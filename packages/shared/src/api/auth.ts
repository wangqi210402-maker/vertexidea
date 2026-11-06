/** Standard auth / write-path headers for `/api/v0`. */
export const AuthHeader = {
  Authorization: 'Authorization',
  IdempotencyKey: 'Idempotency-Key',
  ContentType: 'Content-Type',
} as const

export type AuthHeaderName = (typeof AuthHeader)[keyof typeof AuthHeader]

export const CONTENT_TYPE_JSON = 'application/json'
export const CONTENT_TYPE_MULTIPART = 'multipart/form-data'

/** `Authorization: Bearer <token>` */
export function bearerAuthorization(token: string): string {
  return `Bearer ${token}`
}

export function parseBearerToken(
  authorizationHeader: string | null | undefined,
): string | null {
  if (!authorizationHeader) return null
  const match = /^Bearer\s+(\S+)$/i.exec(authorizationHeader.trim())
  return match?.[1] ?? null
}

/** Headers required on authenticated requests. */
export type AuthenticatedHeaders = {
  Authorization: string
  'Content-Type'?: string
  'Idempotency-Key'?: string
}

export function buildAuthHeaders(
  token: string,
  options?: { idempotencyKey?: string; contentType?: string },
): AuthenticatedHeaders {
  const headers: AuthenticatedHeaders = {
    Authorization: bearerAuthorization(token),
  }
  if (options?.contentType) {
    headers['Content-Type'] = options.contentType
  }
  if (options?.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey
  }
  return headers
}
