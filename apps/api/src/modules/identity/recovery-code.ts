import { normalizeCnMobile, type RecoveryChannel } from '@vertexidea/shared'
import { AppError } from '../../http/errors.js'
import { isPlausibleEmail, normalizeEmail } from '../mail/email.js'

type AccountRow = {
  id: string
  accountStatus: string
  phoneE164: string | null
  email: string | null
}

export async function issueRecoveryCode(
  input: { account: string; channel: RecoveryChannel; ip: string },
  deps: {
    findByPhone: (phoneE164: string) => Promise<AccountRow | null>
    findByEmail: (email: string) => Promise<AccountRow | null>
    sendSms: (phoneE164: string) => Promise<void>
    sendEmail: (email: string) => Promise<void>
  },
): Promise<void> {
  if (input.channel !== 'sms' && input.channel !== 'email') {
    throw AppError.validation('验证码接收方式不正确')
  }
  const phoneE164 = normalizeCnMobile(input.account ?? '')
  const email = phoneE164 ? null : normalizeEmail(input.account ?? '')
  if (!phoneE164 && !isPlausibleEmail(email ?? '')) {
    throw AppError.validation('请输入手机号或邮箱')
  }
  const user = phoneE164
    ? await deps.findByPhone(phoneE164)
    : await deps.findByEmail(email ?? '')
  if (!user || user.accountStatus === 'suspended') return
  if (input.channel === 'sms') {
    if (!user.phoneE164) return
    await deps.sendSms(user.phoneE164)
    return
  }
  if (!user.email) return
  await deps.sendEmail(user.email)
}

export async function resolveRecoveryTarget(
  account: string,
  channel: RecoveryChannel,
  deps: {
    findByPhone: (phoneE164: string) => Promise<AccountRow | null>
    findByEmail: (email: string) => Promise<AccountRow | null>
  },
): Promise<{ userId: string; accountStatus: string; subject: string } | null> {
  const phoneE164 = normalizeCnMobile(account ?? '')
  const email = phoneE164 ? null : normalizeEmail(account ?? '')
  if (!phoneE164 && !isPlausibleEmail(email ?? '')) return null
  const user = phoneE164
    ? await deps.findByPhone(phoneE164)
    : await deps.findByEmail(email ?? '')
  if (!user) return null
  if (channel === 'sms') {
    if (!user.phoneE164) return null
    return {
      userId: user.id,
      accountStatus: user.accountStatus,
      subject: user.phoneE164,
    }
  }
  if (channel !== 'email' || !user.email) return null
  return {
    userId: user.id,
    accountStatus: user.accountStatus,
    subject: user.email,
  }
}
