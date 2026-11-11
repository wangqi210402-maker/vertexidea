import type { RecoveryChannel } from '@vertexidea/shared'
import { AppError } from '../../http/errors.js'
import { assertAccountPassword } from './auth-service.js'

const GENERIC = '验证码错误或已过期'

export async function resetPassword(
  input: {
    account: string
    channel: RecoveryChannel
    code: string
    newPassword: string
  },
  deps: {
    resolve: (
      account: string,
      channel: RecoveryChannel,
    ) => Promise<{ userId: string; accountStatus: string; subject: string } | null>
    consumeCode: (
      subject: string,
      channel: RecoveryChannel,
      code: string,
    ) => Promise<boolean>
    setPassword: (userId: string, newPassword: string) => Promise<void>
    revokeSessions: (userId: string) => Promise<void>
  },
): Promise<void> {
  if (input.channel !== 'sms' && input.channel !== 'email') {
    throw AppError.validation('验证码接收方式不正确')
  }
  assertAccountPassword(input.newPassword ?? '')
  if (!input.newPassword || input.newPassword.length < 8) {
    throw AppError.validation('密码至少 8 位')
  }
  const code = input.code?.trim() ?? ''
  if (!/^\d{6}$/.test(code)) throw AppError.validation(GENERIC)
  const target = await deps.resolve(input.account ?? '', input.channel)
  if (!target || target.accountStatus === 'suspended') {
    throw AppError.validation(GENERIC)
  }
  const consumed = await deps.consumeCode(target.subject, input.channel, code)
  if (!consumed) throw AppError.validation(GENERIC)
  await deps.setPassword(target.userId, input.newPassword)
  await deps.revokeSessions(target.userId)
}
