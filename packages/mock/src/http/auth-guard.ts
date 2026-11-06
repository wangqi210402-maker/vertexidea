import type { DefaultBodyType, StrictRequest } from 'msw'
import { AuthHeader, parseBearerToken } from '@vertexidea/shared'
import { resolveSession, type MockSession } from '../auth/tokens.js'
import { mockDb } from '../store/db.js'
import { forbidden, unauthorized } from './response.js'

export type AuthOk = { ok: true; session: MockSession }
export type AuthFail = { ok: false; response: Response }
export type AuthResult = AuthOk | AuthFail

export function requireAuth(
  request: StrictRequest<DefaultBodyType>,
): AuthResult {
  const header = request.headers.get(AuthHeader.Authorization)
  const token = parseBearerToken(header)
  const session = resolveSession(token)
  if (!session) {
    return { ok: false, response: unauthorized() }
  }
  return { ok: true, session }
}

/** Authenticated + write permitted (rejects forbidden token with 403). */
export function requireWriteAuth(
  request: StrictRequest<DefaultBodyType>,
): AuthResult {
  const auth = requireAuth(request)
  if (!auth.ok) return auth
  if (auth.session.writeForbidden) {
    return { ok: false, response: forbidden() }
  }
  return auth
}

/** Authenticated admin role (role from mock user profile). */
export function requireAdmin(
  request: StrictRequest<DefaultBodyType>,
): AuthResult {
  const auth = requireAuth(request)
  if (!auth.ok) return auth
  const user = mockDb.getUser(auth.session.userId)
  if (!user || user.role !== 'admin') {
    return { ok: false, response: forbidden('需要管理员权限') }
  }
  return auth
}

export function getIdempotencyKey(
  request: StrictRequest<DefaultBodyType>,
): string | null {
  const key = request.headers.get(AuthHeader.IdempotencyKey)
  if (!key || !key.trim()) return null
  return key.trim()
}
