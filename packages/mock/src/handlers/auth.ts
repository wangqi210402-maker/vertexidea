import { http } from 'msw'
import {
  ApiPath,
  type LoginRequest,
  type LoginResponse,
  type LogoutResponse,
} from '@vertexidea/shared'
import { authenticateCredentials } from '../auth/tokens.js'
import { requireAuth } from '../http/auth-guard.js'
import { mswPath } from '../http/paths.js'
import { jsonSuccess, unauthorized, validation } from '../http/response.js'
import { mockDb } from '../store/db.js'

export const authHandlers = [
  http.post(mswPath(ApiPath.authLogin), async ({ request }) => {
    let body: LoginRequest
    try {
      body = (await request.json()) as LoginRequest
    } catch {
      return validation('请求体无效')
    }

    if (!body.email?.trim() || !body.password) {
      return validation('邮箱与密码必填')
    }

    const session = authenticateCredentials(body.email, body.password)
    if (!session) {
      return unauthorized('邮箱或密码错误')
    }

    const user = mockDb.getUser(session.userId)
    if (!user) return unauthorized('用户不存在')

    const data: LoginResponse = {
      token: session.token,
      user,
    }
    return jsonSuccess(data)
  }),

  http.post(mswPath(ApiPath.authLogout), ({ request }) => {
    const auth = requireAuth(request)
    if (!auth.ok) return auth.response
    const data: LogoutResponse = { ok: true }
    return jsonSuccess(data)
  }),
]
