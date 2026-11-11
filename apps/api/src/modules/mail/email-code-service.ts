import { createHmac, randomInt, timingSafeEqual } from 'node:crypto'
import type { Redis } from 'ioredis'
import { VertexErrorCode, type EmailCodePurpose } from '@vertexidea/shared'
import { AppError } from '../../http/errors.js'
import { isPlausibleEmail, normalizeEmail } from './email.js'

const OTP_TTL_SEC = 10 * 60
const COOLDOWN_SEC = 60
const MAX_ATTEMPTS = 5
const EMAIL_HOURLY = 5
const IP_HOURLY = 20
const HOUR_SEC = 60 * 60

type StoredCode = {
  codeHash: string
  attempts: number
}

function emailHash(email: string): string {
  return createHmac('sha256', 'email').update(email).digest('hex')
}

function codeHash(code: string, secret: string): string {
  return createHmac('sha256', secret).update(code).digest('hex')
}

function otpKey(purpose: EmailCodePurpose, email: string): string {
  return `otp:${purpose}:${emailHash(email)}`
}

function coolKey(email: string): string {
  return `otp:cool:${emailHash(email)}`
}

function emailHourKey(email: string): string {
  return `otp:hour:email:${emailHash(email)}`
}

function ipHourKey(ip: string): string {
  return `otp:hour:ip:${ip}`
}

function hashesEqual(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}

function rateLimited(): AppError {
  return new AppError(VertexErrorCode.RATE_LIMIT, '请稍后再试')
}

export class EmailCodeService {
  constructor(
    private readonly redis: Redis,
    private readonly sessionSecret: string,
    private readonly send: (
      to: string,
      code: string,
      purpose: EmailCodePurpose,
    ) => Promise<void>,
  ) {}

  async issue(input: {
    email: string
    purpose: EmailCodePurpose
    ip: string
    accountExists: boolean
    suspended?: boolean
  }): Promise<void> {
    const email = normalizeEmail(input.email)
    if (!isPlausibleEmail(email)) throw AppError.validation('邮箱格式不正确')
    if (
      input.purpose !== 'register' &&
      input.purpose !== 'reset_password' &&
      input.purpose !== 'change_current' &&
      input.purpose !== 'change_new'
    ) {
      throw AppError.validation('验证码用途不正确')
    }
    await this.assertRate(email, input.ip)
    const suppress =
      (input.purpose === 'register' && input.accountExists) ||
      (input.purpose === 'reset_password' &&
        (!input.accountExists || input.suspended === true))
    if (suppress) return

    const code = randomInt(0, 1_000_000).toString().padStart(6, '0')
    const key = otpKey(input.purpose, email)
    const payload: StoredCode = {
      codeHash: codeHash(code, this.sessionSecret),
      attempts: 0,
    }
    await this.redis.set(key, JSON.stringify(payload), 'EX', OTP_TTL_SEC)
    try {
      await this.send(email, code, input.purpose)
    } catch (err) {
      await this.redis.del(key, coolKey(email))
      if (err instanceof AppError) throw err
      throw AppError.internal('邮件服务暂不可用')
    }
  }

  async consume(
    email: string,
    purpose: EmailCodePurpose,
    code: string,
  ): Promise<boolean> {
    const normalized = normalizeEmail(email)
    if (!/^\d{6}$/.test(code)) return false
    const key = otpKey(purpose, normalized)
    const raw = await this.redis.get(key)
    if (!raw) return false
    let stored: StoredCode
    try {
      stored = JSON.parse(raw) as StoredCode
    } catch {
      await this.redis.del(key)
      return false
    }
    if (typeof stored.codeHash !== 'string') {
      await this.redis.del(key)
      return false
    }
    const ok = hashesEqual(stored.codeHash, codeHash(code, this.sessionSecret))
    if (!ok) {
      const attempts = (stored.attempts ?? 0) + 1
      if (attempts >= MAX_ATTEMPTS) {
        await this.redis.del(key)
      } else {
        const ttl = await this.redis.ttl(key)
        const keep = ttl > 0 ? ttl : OTP_TTL_SEC
        await this.redis.set(
          key,
          JSON.stringify({ codeHash: stored.codeHash, attempts }),
          'EX',
          keep,
        )
      }
      return false
    }
    await this.redis.del(key)
    return true
  }

  private async assertRate(email: string, ip: string): Promise<void> {
    const emailCount = await this.bump(emailHourKey(email), HOUR_SEC)
    if (emailCount > EMAIL_HOURLY) throw rateLimited()
    const ipCount = await this.bump(ipHourKey(ip || 'unknown'), HOUR_SEC)
    if (ipCount > IP_HOURLY) throw rateLimited()
    const reserved = await this.redis.set(coolKey(email), '1', 'EX', COOLDOWN_SEC, 'NX')
    if (reserved !== 'OK') throw rateLimited()
  }

  private async bump(key: string, ttlSec: number): Promise<number> {
    const count = await this.redis.incr(key)
    if (count === 1) await this.redis.expire(key, ttlSec)
    return count
  }
}
