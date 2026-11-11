import type { Redis } from 'ioredis'
import { normalizeCnMobile, type Me } from '@vertexidea/shared'
import { AppError } from '../../http/errors.js'

const TICKET_TTL_SEC = 10 * 60

type Ticket = { phoneE164: string | null }

function ticketKey(userId: string): string {
  return `phonechg:${userId}`
}

function parseTicket(raw: string): Ticket | null {
  try {
    const parsed = JSON.parse(raw) as Ticket
    if (!parsed || typeof parsed !== 'object') return null
    if (parsed.phoneE164 === null || typeof parsed.phoneE164 === 'string') {
      return { phoneE164: parsed.phoneE164 }
    }
  } catch {
    return null
  }
  return null
}

/** Current number was proved. The new number is filled in when its code is sent. */
export async function markPhoneChangeVerified(
  redis: Redis,
  userId: string,
): Promise<void> {
  const ticket: Ticket = { phoneE164: null }
  await redis.set(ticketKey(userId), JSON.stringify(ticket), 'EX', TICKET_TTL_SEC)
}

export async function readPhoneChangeTicket(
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

export async function rememberNewPhone(
  redis: Redis,
  userId: string,
  phoneE164: string,
): Promise<void> {
  const ticket: Ticket = { phoneE164 }
  await redis.set(ticketKey(userId), JSON.stringify(ticket), 'EX', TICKET_TTL_SEC)
}

export async function consumePhoneChangeTicket(
  redis: Redis,
  userId: string,
): Promise<Ticket | null> {
  const ticket = await readPhoneChangeTicket(redis, userId)
  if (!ticket) return null
  await redis.del(ticketKey(userId))
  return ticket
}

export function assertNewPhoneAvailable(input: {
  currentE164: string | null
  nextE164: string
  taken: boolean
}): void {
  if (input.currentE164 === input.nextE164 || input.taken) {
    throw AppError.validation('该手机号无法使用')
  }
}

export async function confirmFirstPhone(
  input: { userId: string; phone: string; code: string },
  deps: {
    consumeCode: (phoneE164: string, code: string) => Promise<boolean>
    setPhone: (userId: string, phoneE164: string) => Promise<Me>
    revokeOtherSessions: (userId: string) => Promise<void>
  },
): Promise<Me> {
  const phoneE164 = normalizeCnMobile(input.phone ?? '')
  if (!phoneE164) throw AppError.validation('手机号格式不正确')
  const code = input.code?.trim() ?? ''
  if (!/^\d{6}$/.test(code)) throw AppError.validation('验证码错误或已过期')
  const consumed = await deps.consumeCode(phoneE164, code)
  if (!consumed) throw AppError.validation('验证码错误或已过期')
  const me = await deps.setPhone(input.userId, phoneE164)
  await deps.revokeOtherSessions(input.userId)
  return me
}

export async function confirmPhoneChange(
  input: { userId: string; phone: string; code: string },
  deps: {
    readTicket: (userId: string) => Promise<Ticket | null>
    consumeTicket: (userId: string) => Promise<void>
    consumeCode: (phoneE164: string, code: string) => Promise<boolean>
    setPhone: (userId: string, phoneE164: string) => Promise<Me>
    revokeOtherSessions: (userId: string) => Promise<void>
  },
): Promise<Me> {
  const phoneE164 = normalizeCnMobile(input.phone ?? '')
  if (!phoneE164) throw AppError.validation('手机号格式不正确')
  const code = input.code?.trim() ?? ''
  if (!/^\d{6}$/.test(code)) throw AppError.validation('验证码错误或已过期')
  const ticket = await deps.readTicket(input.userId)
  if (!ticket || ticket.phoneE164 !== phoneE164) {
    throw AppError.validation('请先验证当前手机号')
  }
  const consumed = await deps.consumeCode(phoneE164, code)
  if (!consumed) throw AppError.validation('验证码错误或已过期')
  await deps.consumeTicket(input.userId)
  const me = await deps.setPhone(input.userId, phoneE164)
  await deps.revokeOtherSessions(input.userId)
  return me
}
