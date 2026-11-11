import type { Redis } from 'ioredis'
import type { Me } from '@vertexidea/shared'
import { AppError } from '../../http/errors.js'
import { isPlausibleEmail, normalizeEmail } from '../mail/email.js'

const TICKET_TTL_SEC = 10 * 60

type Ticket = { email: string | null }

function ticketKey(userId: string): string {
  return `emailchg:${userId}`
}

function parseTicket(raw: string): Ticket | null {
  try {
    const parsed = JSON.parse(raw) as Ticket
    if (!parsed || typeof parsed !== 'object') return null
    if (parsed.email === null || typeof parsed.email === 'string') {
      return { email: parsed.email }
    }
  } catch {
    return null
  }
  return null
}

export function requireEmail(value: string): string {
  const email = normalizeEmail(value)
  if (!isPlausibleEmail(email)) throw AppError.validation('邮箱格式不正确')
  return email
}

export async function markEmailChangeVerified(
  redis: Redis,
  userId: string,
): Promise<void> {
  const ticket: Ticket = { email: null }
  await redis.set(ticketKey(userId), JSON.stringify(ticket), 'EX', TICKET_TTL_SEC)
}

export async function readEmailChangeTicket(
  redis: Redis,
  userId: string,
): Promise<Ticket | null> {
  const raw = await redis.get(ticketKey(userId))
  if (!raw) return null
  const ticket = parseTicket(raw)
  if (!ticket) {
    await redis.del(ticketKey(userId))
    return null
  }
  return ticket
}

export async function rememberNewEmail(
  redis: Redis,
  userId: string,
  email: string,
): Promise<void> {
  const ticket: Ticket = { email }
  await redis.set(ticketKey(userId), JSON.stringify(ticket), 'EX', TICKET_TTL_SEC)
}

export async function consumeEmailChangeTicket(
  redis: Redis,
  userId: string,
): Promise<Ticket | null> {
  const ticket = await readEmailChangeTicket(redis, userId)
  if (!ticket) return null
  await redis.del(ticketKey(userId))
  return ticket
}

export function assertNewEmailAvailable(input: {
  currentEmail: string | null
  nextEmail: string
  taken: boolean
}): void {
  if (input.currentEmail === input.nextEmail || input.taken) {
    throw AppError.validation('该邮箱无法使用')
  }
}

export async function confirmEmailChange(
  input: { userId: string; email: string; code: string; firstBind: boolean },
  deps: {
    readTicket: (userId: string) => Promise<Ticket | null>
    consumeTicket: (userId: string) => Promise<void>
    consumeCode: (email: string, code: string) => Promise<boolean>
    setEmail: (userId: string, email: string) => Promise<Me>
    revokeOtherSessions: (userId: string) => Promise<void>
  },
): Promise<Me> {
  const email = requireEmail(input.email ?? '')
  const code = input.code?.trim() ?? ''
  if (!/^\d{6}$/.test(code)) throw AppError.validation('验证码错误或已过期')
  if (!input.firstBind) {
    const ticket = await deps.readTicket(input.userId)
    if (!ticket || ticket.email !== email) {
      throw AppError.validation('请先验证当前邮箱')
    }
  }
  const consumed = await deps.consumeCode(email, code)
  if (!consumed) throw AppError.validation('验证码错误或已过期')
  if (!input.firstBind) await deps.consumeTicket(input.userId)
  const me = await deps.setEmail(input.userId, email)
  await deps.revokeOtherSessions(input.userId)
  return me
}
