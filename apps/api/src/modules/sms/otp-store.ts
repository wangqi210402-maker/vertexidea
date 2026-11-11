import { createHmac, randomInt, timingSafeEqual } from 'node:crypto'
import type { Redis } from 'ioredis'
import { VertexErrorCode } from '@vertexidea/shared'
import { AppError } from '../../http/errors.js'

const OTP_TTL_SEC = 10 * 60
const COOLDOWN_SEC = 60
const MAX_ATTEMPTS = 5
const SUBJECT_HOURLY = 5
const IP_HOURLY = 20
const HOUR_SEC = 60 * 60

type StoredCode = {
  codeHash: string
  attempts: number
}

function subjectHash(subject: string): string {
  return createHmac('sha256', 'sms-phone').update(subject).digest('hex')
}

function codeHash(code: string, secret: string): string {
  return createHmac('sha256', secret).update(code).digest('hex')
}

function otpKey(purpose: string, subject: string): string {
  return `otp:${purpose}:${subjectHash(subject)}`
}

function coolKey(subject: string): string {
  return `otp:cool:${subjectHash(subject)}`
}

function subjectHourKey(subject: string): string {
  return `otp:hour:phone:${subjectHash(subject)}`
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

/** Redis OTP protocol. The subject is hashed; the code is stored as an HMAC. */
export class OtpStore {
  constructor(
    private readonly redis: Redis,
    private readonly sessionSecret: string,
  ) {}

  /** Cooldown and hourly caps. Call before deciding whether to send. */
  async reserve(subject: string, ip: string): Promise<void> {
    const subjectCount = await this.bump(subjectHourKey(subject), HOUR_SEC)
    if (subjectCount > SUBJECT_HOURLY) throw rateLimited()
    const ipCount = await this.bump(ipHourKey(ip || 'unknown'), HOUR_SEC)
    if (ipCount > IP_HOURLY) throw rateLimited()
    const reserved = await this.redis.set(
      coolKey(subject),
      '1',
      'EX',
      COOLDOWN_SEC,
      'NX',
    )
    if (reserved !== 'OK') throw rateLimited()
  }

  async put(purpose: string, subject: string): Promise<string> {
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0')
    const payload: StoredCode = {
      codeHash: codeHash(code, this.sessionSecret),
      attempts: 0,
    }
    await this.redis.set(
      otpKey(purpose, subject),
      JSON.stringify(payload),
      'EX',
      OTP_TTL_SEC,
    )
    return code
  }

  async drop(purpose: string, subject: string): Promise<void> {
    await this.redis.del(otpKey(purpose, subject), coolKey(subject))
  }

  async consume(
    purpose: string,
    subject: string,
    code: string,
  ): Promise<boolean> {
    if (!/^\d{6}$/.test(code)) return false
    const key = otpKey(purpose, subject)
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

  private async bump(key: string, ttlSec: number): Promise<number> {
    const count = await this.redis.incr(key)
    if (count === 1) await this.redis.expire(key, ttlSec)
    return count
  }
}
