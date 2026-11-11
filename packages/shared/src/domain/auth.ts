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

/** Login credentials — never store plaintext on the client beyond the submit body. */
export type LoginRequest = {
  email: string
  password: string
}

export type LoginResponse = {
  token: string
  user: Me
}

export type LogoutResponse = {
  ok: true
}

export type EmailCodePurpose = 'register' | 'login'

export type SendEmailCodeRequest = {
  email: string
  purpose: EmailCodePurpose
}

export type SendEmailCodeResponse = {
  ok: true
}

export type RegisterRequest = {
  email: string
  code: string
  password: string
  displayName?: string
}

export type LoginWithCodeRequest = {
  email: string
  code: string
}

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
