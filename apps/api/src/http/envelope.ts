import type { FastifyReply } from 'fastify'
import { apiSuccess, type ApiSuccess } from '@vertexidea/shared'
import { AppError } from './errors.js'

export function sendSuccess<T>(
  reply: FastifyReply,
  data: T,
  requestId: string,
  status = 200,
): FastifyReply {
  const body: ApiSuccess<T> = apiSuccess(data, { requestId })
  return reply.status(status).send(body)
}

export function sendAppError(
  reply: FastifyReply,
  err: AppError,
  requestId: string,
): FastifyReply {
  return reply.status(err.status).send(err.toApiError(requestId))
}
