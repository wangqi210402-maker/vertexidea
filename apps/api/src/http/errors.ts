import {
  VertexErrorCode,
  httpStatusForCode,
  type ApiError,
} from '@vertexidea/shared'

export class AppError extends Error {
  readonly code: string
  readonly status: number
  readonly details?: unknown

  constructor(code: string, message: string, details?: unknown) {
    super(message)
    this.name = 'AppError'
    this.code = code
    this.status = httpStatusForCode(code)
    this.details = details
  }

  static unauthorized(message = 'Unauthorized'): AppError {
    return new AppError(VertexErrorCode.UNAUTHORIZED, message)
  }

  static forbidden(message = 'Forbidden'): AppError {
    return new AppError(VertexErrorCode.FORBIDDEN, message)
  }

  static validation(message: string, details?: unknown): AppError {
    return new AppError(VertexErrorCode.VALIDATION, message, details)
  }

  static notFound(message = 'Not found'): AppError {
    return new AppError(VertexErrorCode.NOT_FOUND, message)
  }

  static conflict(message: string, details?: unknown): AppError {
    return new AppError(VertexErrorCode.CONFLICT, message, details)
  }

  static quota(message: string, details?: unknown): AppError {
    return new AppError(VertexErrorCode.QUOTA, message, details)
  }

  static idempotency(message: string, details?: unknown): AppError {
    return new AppError(VertexErrorCode.IDEMPOTENCY, message, details)
  }

  static internal(message = 'Internal error'): AppError {
    return new AppError(VertexErrorCode.INTERNAL, message)
  }

  toApiError(requestId: string): ApiError {
    const error: ApiError['error'] = {
      code: this.code,
      message: this.message,
    }
    if (this.details !== undefined) error.details = this.details
    return { ok: false, error, meta: { requestId } }
  }
}
