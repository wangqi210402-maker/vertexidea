import { randomBytes, createHash } from 'node:crypto'

export function newId(prefix: string): string {
  return `${prefix}_${randomBytes(12).toString('hex')}`
}

export function hashToken(token: string, secret: string): string {
  return createHash('sha256').update(`${secret}:${token}`).digest('hex')
}

export function newAccessToken(): string {
  return randomBytes(32).toString('base64url')
}

export function requestId(): string {
  return `req_${randomBytes(8).toString('hex')}`
}
