/**
 * Canonical Vertexidea error codes.
 * HTTP mapping is authoritative on the server (mock/api); clients must not invent codes.
 */
export const VertexErrorCode = {
  UNAUTHORIZED: 'VERTEX_UNAUTHORIZED',
  FORBIDDEN: 'VERTEX_FORBIDDEN',
  VALIDATION: 'VERTEX_VALIDATION',
  NOT_FOUND: 'VERTEX_NOT_FOUND',
  CONFLICT: 'VERTEX_CONFLICT',
  QUOTA: 'VERTEX_QUOTA',
  RATE_LIMIT: 'VERTEX_RATE_LIMIT',
  IDEMPOTENCY: 'VERTEX_IDEMPOTENCY',
  INTERNAL: 'VERTEX_INTERNAL',
} as const

export type VertexErrorCode =
  (typeof VertexErrorCode)[keyof typeof VertexErrorCode]

/** Suggested HTTP status for each Vertexidea error code. */
export const VertexErrorHttpStatus: Record<VertexErrorCode, number> = {
  VERTEX_UNAUTHORIZED: 401,
  VERTEX_FORBIDDEN: 403,
  VERTEX_VALIDATION: 400,
  VERTEX_NOT_FOUND: 404,
  VERTEX_CONFLICT: 409,
  VERTEX_QUOTA: 402,
  VERTEX_RATE_LIMIT: 429,
  VERTEX_IDEMPOTENCY: 409,
  VERTEX_INTERNAL: 500,
}

export function httpStatusForCode(code: string): number {
  if (code in VertexErrorHttpStatus) {
    return VertexErrorHttpStatus[code as VertexErrorCode]
  }
  return 500
}
