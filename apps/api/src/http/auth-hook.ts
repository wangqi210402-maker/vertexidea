import type { FastifyRequest } from 'fastify'
import { parseBearerToken, AuthHeader } from '@vertexidea/shared'
import type { AppContext } from '../app-context.js'
import type { AuthContext } from '../modules/identity/auth-service.js'
import { AppError } from './errors.js'

declare module 'fastify' {
  interface FastifyRequest {
    requestId: string
    auth?: AuthContext
  }
}

export async function requireAuth(
  ctx: AppContext,
  request: FastifyRequest,
): Promise<AuthContext> {
  const header = request.headers[AuthHeader.Authorization.toLowerCase()]
  const token = parseBearerToken(
    typeof header === 'string' ? header : Array.isArray(header) ? header[0] : null,
  )
  const auth = await ctx.auth.resolveBearer(token)
  request.auth = auth
  return auth
}

/** Guest-friendly: missing/invalid Bearer → null (does not throw). */
export async function tryAuth(
  ctx: AppContext,
  request: FastifyRequest,
): Promise<AuthContext | null> {
  try {
    return await requireAuth(ctx, request)
  } catch {
    return null
  }
}

export function getIdempotencyKey(request: FastifyRequest): string | null {
  const raw =
    request.headers[AuthHeader.IdempotencyKey.toLowerCase()] ??
    request.headers['idempotency-key']
  if (typeof raw === 'string' && raw.trim()) return raw.trim()
  if (Array.isArray(raw) && raw[0]?.trim()) return raw[0].trim()
  return null
}

export function requireIdempotencyKey(request: FastifyRequest): string {
  const key = getIdempotencyKey(request)
  if (!key) throw AppError.validation('Idempotency-Key required')
  return key
}
