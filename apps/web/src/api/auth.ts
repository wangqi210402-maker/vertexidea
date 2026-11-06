import {
  ApiPath,
  CONTENT_TYPE_JSON,
  type LoginRequest,
  type LoginResponse,
  type LogoutResponse,
} from '@vertexidea/shared'
import { apiFetch } from './client'

export function login(body: LoginRequest): Promise<LoginResponse> {
  return apiFetch<LoginResponse>(ApiPath.authLogin, {
    method: 'POST',
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function logout(token: string): Promise<LogoutResponse> {
  return apiFetch<LogoutResponse>(ApiPath.authLogout, {
    method: 'POST',
    token,
  })
}
