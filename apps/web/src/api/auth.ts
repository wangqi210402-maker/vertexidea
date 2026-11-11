import {
  ApiPath,
  AuthHeader,
  CONTENT_TYPE_JSON,
  type LoginRequest,
  type LoginResponse,
  type LoginWithCodeRequest,
  type LogoutResponse,
  type RegisterRequest,
  type SendEmailCodeRequest,
  type SendEmailCodeResponse,
} from '@vertexidea/shared'
import { apiFetch } from './client'

export function login(body: LoginRequest): Promise<LoginResponse> {
  return apiFetch<LoginResponse>(ApiPath.authLogin, {
    method: 'POST',
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function loginWithCode(
  body: LoginWithCodeRequest,
): Promise<LoginResponse> {
  return apiFetch<LoginResponse>(ApiPath.authLoginCode, {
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

export function logout(token: string): Promise<LogoutResponse> {
  return apiFetch<LogoutResponse>(ApiPath.authLogout, {
    method: 'POST',
    token,
  })
}
