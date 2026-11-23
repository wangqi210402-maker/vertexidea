import type { Me } from './me.js'

/** Shown when a password contains Han characters. */
export const PASSWORD_HAN_MESSAGE = '密码不能包含中文'

/** Drop Han characters as the user types or pastes. */
export function stripHan(value: string): string {
  return value.replace(/\p{Script=Han}/gu, '')
}

/** Reject passwords that contain Han characters. */
export function assertPasswordCharset(password: string): void {
  if (/\p{Script=Han}/u.test(password)) {
    throw new Error(PASSWORD_HAN_MESSAGE)
  }
}

/**
 * Login credentials. `phone` is the login box: a mainland mobile or a bound
 * email, plus the account password. Never store plaintext beyond the submit body.
 */
export type LoginRequest = {
  phone: string
  password: string
}

export type LoginResponse = {
  token: string
  user: Me
}

export type LogoutResponse = {
  ok: true
}

export const EMAIL_CODE_PURPOSES = [
  'register',
  'reset_password',
  'change_current',
  'change_new',
] as const

export type EmailCodePurpose = (typeof EMAIL_CODE_PURPOSES)[number]

/** Purposes a logged-out client may request. Bind codes stay on the session. */
export const PUBLIC_EMAIL_PURPOSES = ['register', 'reset_password'] as const

export type PublicEmailPurpose = (typeof PUBLIC_EMAIL_PURPOSES)[number]

export function isPublicEmailPurpose(value: string): value is PublicEmailPurpose {
  return (PUBLIC_EMAIL_PURPOSES as readonly string[]).includes(value)
}

export type SendEmailCodeRequest = {
  email: string
  purpose: PublicEmailPurpose
}

export type SendEmailCodeResponse = {
  ok: true
}

export type PhoneRegisterRequest = {
  phone: string
  code: string
  password: string
  displayName?: string
  /** Optional direct-inviter code. Empty registers with no parent. */
  inviteCode?: string
}

export type EmailRegisterRequest = {
  email: string
  code: string
  password: string
  displayName?: string
  /** Optional direct-inviter code. Empty registers with no parent. */
  inviteCode?: string
}

export type RegisterRequest = PhoneRegisterRequest | EmailRegisterRequest

/** Admin SMTP settings. Secret plaintext never appears on this shape. */
export type AdminMailSettings = {
  host: string
  port: number
  secure: boolean
  username: string
  fromAddress: string
  secretConfigured: boolean
}

/** Write-only secret: omit or blank keeps the stored ciphertext. */
export type UpdateAdminMailSettings = {
  host: string
  port: number
  secure: boolean
  username: string
  fromAddress: string
  secret?: string
}

export type AdminMailTestRequest = {
  to: string
}

export type AdminMailTestResult = {
  ok: true
}
