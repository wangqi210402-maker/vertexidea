import {
  ApiPath,
  AuthHeader,
  CONTENT_TYPE_JSON,
  type LoginRequest,
  type LoginResponse,
  type LogoutResponse,
  type PhoneOkResult,
  type RegisterRequest,
  type ResetPasswordRequest,
  type ResetPasswordResult,
  type SendEmailCodeRequest,
  type SendEmailCodeResponse,
  type SendRecoveryCodeRequest,
  type SendRecoveryCodeResponse,
  type SendSmsCodeRequest,
  type SendSmsCodeResponse,
} from '@vertexidea/shared'
import { apiFetch } from './client'

export function login(body: LoginRequest): Promise<LoginResponse> {
  return apiFetch<LoginResponse>(ApiPath.authLogin, {
    method: 'POST',
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function sendEmailCode(
  body: SendEmailCodeRequest,
): Promise<SendEmailCodeResponse> {
  return apiFetch<SendEmailCodeResponse>(ApiPath.authEmailCode, {
    method: 'POST',
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function sendRecoveryCode(
  body: SendRecoveryCodeRequest,
): Promise<SendRecoveryCodeResponse> {
  return apiFetch<SendRecoveryCodeResponse>(ApiPath.authRecoveryCode, {
    method: 'POST',
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function sendSmsCode(
  body: SendSmsCodeRequest,
): Promise<SendSmsCodeResponse> {
  return apiFetch<SendSmsCodeResponse>(ApiPath.authSmsCode, {
    method: 'POST',
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function registerAccount(
  body: RegisterRequest,
  idempotencyKey: string,
): Promise<LoginResponse> {
  return apiFetch<LoginResponse>(ApiPath.authRegister, {
    method: 'POST',
    idempotencyKey,
    headers: {
      'Content-Type': CONTENT_TYPE_JSON,
      [AuthHeader.IdempotencyKey]: idempotencyKey,
    },
    body: JSON.stringify(body),
  })
}

export function resetPassword(
  body: ResetPasswordRequest,
  idempotencyKey: string,
): Promise<ResetPasswordResult> {
  return apiFetch<ResetPasswordResult>(ApiPath.authPasswordReset, {
    method: 'POST',
    idempotencyKey,
    headers: {
      'Content-Type': CONTENT_TYPE_JSON,
      [AuthHeader.IdempotencyKey]: idempotencyKey,
    },
    body: JSON.stringify(body),
  })
}

export function logout(token: string): Promise<LogoutResponse> {
  return apiFetch<LogoutResponse>(ApiPath.authLogout, {
    method: 'POST',
    token,
  })
}

export type { PhoneOkResult }
