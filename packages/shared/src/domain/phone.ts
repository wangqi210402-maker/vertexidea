/** Mainland China mobile, stored as E.164 (`+8613800138000`). */
const CN_MOBILE = /^1[3-9]\d{9}$/

export const SMS_CODE_PURPOSES = [
  'register',
  'reset_password',
  'change_current',
  'change_new',
] as const

export type SmsCodePurpose = (typeof SMS_CODE_PURPOSES)[number]

/** Purposes a logged-out client may request. Change-phone codes are session-scoped. */
export const PUBLIC_SMS_PURPOSES = ['register', 'reset_password'] as const

export type PublicSmsPurpose = (typeof PUBLIC_SMS_PURPOSES)[number]

export function isPublicSmsPurpose(value: string): value is PublicSmsPurpose {
  return (PUBLIC_SMS_PURPOSES as readonly string[]).includes(value)
}

/**
 * Accepts `13800138000`, `8613800138000`, or `+86 138-0013-8000`.
 * Returns E.164, or null when the number is not a mainland mobile.
 */
export function normalizeCnMobile(input: string): string | null {
  const digits = input.replace(/\D/g, '')
  const national =
    digits.startsWith('86') && digits.length === 13 ? digits.slice(2) : digits
  if (!CN_MOBILE.test(national)) return null
  return `+86${national}`
}

/** Domestic 11-digit form sent to Aliyun SendSms. */
export function cnMobileNational(e164: string): string {
  return e164.startsWith('+86') ? e164.slice(3) : e164
}

/** Display form, e.g. `138****8000`. Never the full number. */
export function maskCnMobile(e164: string): string {
  const national = cnMobileNational(e164)
  if (national.length < 7) return '****'
  return `${national.slice(0, 3)}****${national.slice(-4)}`
}

/** Account chip: masked phone, then a leftover email, then a fallback. */
export function accountLabel(input: {
  phoneMasked?: string | null
  email?: string | null
}): string {
  return input.phoneMasked || input.email || '未绑定手机'
}

export type SendSmsCodeRequest = {
  phone: string
  purpose: PublicSmsPurpose
}

export type SendSmsCodeResponse = {
  ok: true
}

export type RecoveryChannel = 'sms' | 'email'

export type SendRecoveryCodeRequest = {
  account: string
  channel: RecoveryChannel
}

export type SendRecoveryCodeResponse = {
  ok: true
}

export type ResetPasswordRequest = {
  account: string
  channel: RecoveryChannel
  code: string
  newPassword: string
}

export type ResetPasswordResult = {
  ok: true
}

export type VerifyCurrentPhoneRequest = {
  code: string
}

export type VerifyCurrentPhoneResult = {
  ok: true
}

export type SendNewPhoneCodeRequest = {
  phone: string
}

export type PhoneOkResult = {
  ok: true
}
