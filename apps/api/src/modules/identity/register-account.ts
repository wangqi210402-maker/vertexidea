import {
  cnMobileNational,
  normalizeCnMobile,
  readInviteCode,
  type EmailRegisterRequest,
  type LoginResponse,
} from '@vertexidea/shared'
import { AppError } from '../../http/errors.js'
import { isUniqueViolation } from '../../infra/pg-errors.js'
import { assertAccountPassword } from './auth-service.js'

export async function registerAccount(
  input: {
    phone: string
    code: string
    password: string
    displayName?: string
    inviteCode?: string
  },
  deps: {
    phoneTaken: (phoneE164: string) => Promise<boolean>
    consumeCode: (phoneE164: string, code: string) => Promise<boolean>
    resolveInviter?: (code: string) => Promise<string>
    provision: (input: {
      phoneE164: string
      password: string
      displayName: string
      invitedByUserId: string | null
    }) => Promise<string>
    issueSession: (userId: string) => Promise<LoginResponse>
  },
): Promise<LoginResponse> {
  const phoneE164 = normalizeCnMobile(input.phone ?? '')
  if (!phoneE164) throw AppError.validation('手机号格式不正确')
  assertAccountPassword(input.password ?? '')
  if (!input.password || input.password.length < 8) {
    throw AppError.validation('密码至少 8 位')
  }
  const code = input.code?.trim() ?? ''
  if (!/^\d{6}$/.test(code)) throw AppError.validation('验证码格式不正确')
  const invitedByUserId = await resolveInvitedBy(input.inviteCode, deps.resolveInviter)
  const consumed = await deps.consumeCode(phoneE164, code)
  if (!consumed) throw AppError.validation('验证码错误或已过期')
  if (await deps.phoneTaken(phoneE164)) throw AppError.conflict('该手机号已注册')
  const national = cnMobileNational(phoneE164)
  const displayName = (input.displayName?.trim() || `用户${national.slice(-4)}`).slice(
    0,
    256,
  )
  let userId: string
  try {
    userId = await deps.provision({
      phoneE164,
      password: input.password,
      displayName,
      invitedByUserId,
    })
  } catch (err) {
    if (isUniqueViolation(err)) throw AppError.conflict('该手机号已注册')
    throw err
  }
  return deps.issueSession(userId)
}

export async function registerWithEmail(
  input: EmailRegisterRequest,
  deps: {
    emailTaken: (email: string) => Promise<boolean>
    consumeCode: (email: string, code: string) => Promise<boolean>
    resolveInviter?: (code: string) => Promise<string>
    provision: (input: {
      email: string
      password: string
      displayName: string
      invitedByUserId: string | null
    }) => Promise<string>
    issueSession: (userId: string) => Promise<LoginResponse>
    normalize: (email: string) => string | null
  },
): Promise<LoginResponse> {
  const email = deps.normalize(input.email ?? '')
  if (!email) throw AppError.validation('邮箱格式不正确')
  assertAccountPassword(input.password ?? '')
  if (!input.password || input.password.length < 8) {
    throw AppError.validation('密码至少 8 位')
  }
  const code = input.code?.trim() ?? ''
  if (!/^\d{6}$/.test(code)) throw AppError.validation('验证码格式不正确')
  const invitedByUserId = await resolveInvitedBy(input.inviteCode, deps.resolveInviter)
  const consumed = await deps.consumeCode(email, code)
  if (!consumed) throw AppError.validation('验证码错误或已过期')
  if (await deps.emailTaken(email)) throw AppError.conflict('该邮箱已注册')
  const local = email.split('@')[0] || '用户'
  const displayName = (input.displayName?.trim() || local).slice(0, 256)
  let userId: string
  try {
    userId = await deps.provision({
      email,
      password: input.password,
      displayName,
      invitedByUserId,
    })
  } catch (err) {
    if (isUniqueViolation(err)) throw AppError.conflict('该邮箱已注册')
    throw err
  }
  return deps.issueSession(userId)
}

async function resolveInvitedBy(
  inviteCode: string | undefined,
  resolveInviter: ((code: string) => Promise<string>) | undefined,
): Promise<string | null> {
  const invite = readInviteCode(inviteCode)
  if (!invite.ok) throw AppError.validation('邀请码不正确')
  if (!invite.code) return null
  if (!resolveInviter) throw AppError.internal('邀请码校验缺失')
  return resolveInviter(invite.code)
}
