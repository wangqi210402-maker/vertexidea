import {
  ApiPath,
  CONTENT_TYPE_JSON,
  type BindEmailRequest,
  type BindEmailResult,
  type BindPhoneRequest,
  type BindPhoneResult,
  type ChangePasswordRequest,
  type PhoneOkResult,
  type SendNewEmailCodeRequest,
  type SendNewPhoneCodeRequest,
  type VerifyCurrentEmailRequest,
  type VerifyCurrentEmailResult,
  type VerifyCurrentPhoneRequest,
  type VerifyCurrentPhoneResult,
  type ChangePasswordResult,
  type Me,
  type Page,
  type PointsLedgerEntry,
  type PointsLedgerQuery,
  type UpdateMeRequest,
  type UpdateMeResult,
} from '@vertexidea/shared'
import { apiFetch } from './client'

export function fetchMe(token: string): Promise<Me> {
  return apiFetch<Me>(ApiPath.me, { method: 'GET', token })
}

export function updateMe(
  token: string,
  body: UpdateMeRequest,
  idempotencyKey: string,
): Promise<UpdateMeResult> {
  return apiFetch<UpdateMeResult>(ApiPath.me, {
    method: 'PATCH',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function changePassword(
  token: string,
  body: ChangePasswordRequest,
  idempotencyKey: string,
): Promise<ChangePasswordResult> {
  return apiFetch<ChangePasswordResult>(ApiPath.mePassword, {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function challengeCurrentPhone(token: string): Promise<PhoneOkResult> {
  return apiFetch<PhoneOkResult>(ApiPath.mePhoneChallenge, {
    method: 'POST',
    token,
  })
}

export function verifyCurrentPhone(
  token: string,
  body: VerifyCurrentPhoneRequest,
): Promise<VerifyCurrentPhoneResult> {
  return apiFetch<VerifyCurrentPhoneResult>(ApiPath.mePhoneChallengeVerify, {
    method: 'POST',
    token,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function sendNewPhoneCode(
  token: string,
  body: SendNewPhoneCodeRequest,
): Promise<PhoneOkResult> {
  return apiFetch<PhoneOkResult>(ApiPath.mePhoneCode, {
    method: 'POST',
    token,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function bindPhone(
  token: string,
  body: BindPhoneRequest,
  idempotencyKey: string,
): Promise<BindPhoneResult> {
  return apiFetch<BindPhoneResult>(ApiPath.mePhone, {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function challengeCurrentEmail(token: string): Promise<PhoneOkResult> {
  return apiFetch<PhoneOkResult>(ApiPath.meEmailChallenge, {
    method: 'POST',
    token,
  })
}

export function verifyCurrentEmail(
  token: string,
  body: VerifyCurrentEmailRequest,
): Promise<VerifyCurrentEmailResult> {
  return apiFetch<VerifyCurrentEmailResult>(ApiPath.meEmailChallengeVerify, {
    method: 'POST',
    token,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function sendNewEmailCode(
  token: string,
  body: SendNewEmailCodeRequest,
): Promise<PhoneOkResult> {
  return apiFetch<PhoneOkResult>(ApiPath.meEmailCode, {
    method: 'POST',
    token,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function bindEmail(
  token: string,
  body: BindEmailRequest,
  idempotencyKey: string,
): Promise<BindEmailResult> {
  return apiFetch<BindEmailResult>(ApiPath.meEmail, {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

export function fetchPointsLedger(
  token: string,
  query?: PointsLedgerQuery,
): Promise<Page<PointsLedgerEntry>> {
  const params = new URLSearchParams()
  if (query?.page) params.set('page', String(query.page))
  if (query?.pageSize) params.set('pageSize', String(query.pageSize))
  if (query?.kind && query.kind !== 'all') params.set('kind', query.kind)
  if (query?.rangeDays && query.rangeDays > 0) {
    params.set('rangeDays', String(query.rangeDays))
  }
  const qs = params.toString()
  return apiFetch<Page<PointsLedgerEntry>>(
    `${ApiPath.mePointsLedger}${qs ? `?${qs}` : ''}`,
    { method: 'GET', token },
  )
}
