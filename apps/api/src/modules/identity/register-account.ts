import type { LoginResponse } from '@vertexidea/shared'
import { AppError } from '../../http/errors.js'
import { isUniqueViolation } from '../../infra/pg-errors.js'
import { isPlausibleEmail, normalizeEmail } from '../mail/email.js'
import { assertAccountPassword } from './auth-service.js'

export async function registerAccount(
  input: {
    email: string
    code: string
    password: string
    displayName?: string
  },
  deps: {
    emailTaken: (email: string) => Promise<boolean>
    consumeCode: (email: string, code: string) => Promise<boolean>
    provision: (input: {
      email: string
      password: string
      displayName: string
    }) => Promise<string>
    issueSession: (userId: string) => Promise<LoginResponse>
  },
): Promise<LoginResponse> {
  const email = normalizeEmail(input.email ?? '')
  if (!isPlausibleEmail(email)) throw AppError.validation('邮箱格式不正确')
  assertAccountPassword(input.password ?? '')
  if (!input.password || input.password.length < 8) {
    throw AppError.validation('密码至少 8 位')
  }
  const code = input.code?.trim() ?? ''
  if (!/^\d{6}$/.test(code)) throw AppError.validation('验证码格式不正确')
  const consumed = await deps.consumeCode(email, code)
  if (!consumed) throw AppError.validation('验证码错误或已过期')
  if (await deps.emailTaken(email)) throw AppError.conflict('该邮箱已注册')
  const local = email.split('@')[0] || '用户'
  const displayName = (input.displayName?.trim() || local).slice(0, 256)
  let userId: string
  try {
    userId = await deps.provision({ email, password: input.password, displayName })
  } catch (err) {
    if (isUniqueViolation(err)) throw AppError.conflict('该邮箱已注册')
    throw err
  }
  return deps.issueSession(userId)
}

export async function loginWithEmailCode(
  input: { email: string; code: string },
  deps: {
    consumeCode: (email: string, code: string) => Promise<boolean>
    findUser: (
      email: string,
    ) => Promise<{ id: string; accountStatus: string } | null>
    issueSession: (userId: string) => Promise<LoginResponse>
  },
): Promise<LoginResponse> {
  const email = normalizeEmail(input.email ?? '')
  if (!isPlausibleEmail(email)) throw AppError.validation('邮箱格式不正确')
  const code = input.code?.trim() ?? ''
  if (!/^\d{6}$/.test(code)) throw AppError.validation('验证码错误或已过期')
  const consumed = await deps.consumeCode(email, code)
  if (!consumed) throw AppError.validation('验证码错误或已过期')
  const user = await deps.findUser(email)
  if (!user) throw AppError.validation('验证码错误或已过期')
  if (user.accountStatus === 'suspended') {
    throw AppError.forbidden('Account suspended')
  }
  return deps.issueSession(user.id)
}
