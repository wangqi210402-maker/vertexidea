import { createHash } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { errorTranslations } from '@vertexidea/db'
import type { Db } from '../../infra/pg.js'

const LATIN_WORD = /[A-Za-z]{4,}/
const HAN = /\p{Script=Han}/u
const SOURCE_MAX = 800
const ZH_MAX = 400
const REDIS_TTL_SEC = 30 * 24 * 60 * 60
const NEGATIVE_MS = 60_000

export type TranslationMemory = {
  load(hash: string): Promise<string | null>
  store(hash: string, source: string, zh: string): Promise<string>
}

export type FailureTranslator = (source: string) => Promise<string>

const inflight = new Map<string, Promise<string>>()
const negativeUntil = new Map<string, number>()
let bound: FailureTranslator | null = null

export function bindFailureLocalizer(fn: FailureTranslator | null): void {
  bound = fn
}

/** Worker hook. Unbound (API, tests) returns the message unchanged. */
export async function localizeFailureForUser(message: string): Promise<string> {
  if (!bound) return message
  try {
    return await bound(message)
  } catch {
    return message
  }
}

export function normalizeFailureSource(message: string): string {
  return message
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, SOURCE_MAX)
}

export function failureNeedsTranslation(message: string): boolean {
  return LATIN_WORD.test(message)
}

export function failureSourceHash(source: string): string {
  return createHash('sha256').update(source).digest('hex')
}

/** Accept a translator reply only when it is a short Chinese sentence. */
export function acceptTranslation(raw: string): string | null {
  let text = raw.trim()
  if (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith('「') && text.endsWith('」'))
  ) {
    text = text.slice(1, -1).trim()
  }
  text = text.replace(/\s+/g, ' ')
  if (!text || text.length > ZH_MAX) return null
  if (!HAN.test(text)) return null
  return text
}

/**
 * Return cached Chinese for this source, or translate once and remember it.
 * A miss that fails is not stored; the same text is skipped for a minute
 * in this process so a down translator does not stall every job.
 */
export async function localizeFailureMessage(
  message: string,
  deps: { memory: TranslationMemory; translate: FailureTranslator },
): Promise<string> {
  const original = message.trim()
  const source = normalizeFailureSource(original)
  if (!source || !failureNeedsTranslation(source)) return original || '任务失败'
  const hash = failureSourceHash(source)
  if ((negativeUntil.get(hash) ?? 0) > Date.now()) return original

  const cached = await deps.memory.load(hash).catch(() => null)
  if (cached) return cached

  let pending = inflight.get(hash)
  if (!pending) {
    pending = translateOnce(original, source, hash, deps).finally(() => {
      inflight.delete(hash)
    })
    inflight.set(hash, pending)
  }
  return pending
}

async function translateOnce(
  original: string,
  source: string,
  hash: string,
  deps: { memory: TranslationMemory; translate: FailureTranslator },
): Promise<string> {
  try {
    const again = await deps.memory.load(hash).catch(() => null)
    if (again) return again
    const zh = acceptTranslation(await deps.translate(source))
    if (!zh) {
      negativeUntil.set(hash, Date.now() + NEGATIVE_MS)
      return original
    }
    try {
      return await deps.memory.store(hash, source, zh)
    } catch {
      return zh
    }
  } catch {
    negativeUntil.set(hash, Date.now() + NEGATIVE_MS)
    return original
  }
}

type RedisLike = {
  get(key: string): Promise<string | null>
  set(
    key: string,
    value: string,
    expiryMode: 'EX',
    ttlSec: number,
  ): Promise<unknown>
}

export function createTranslationMemory(
  db: Db,
  redis: RedisLike,
): TranslationMemory {
  const keyFor = (hash: string) => `errzh:${hash}`
  return {
    async load(hash) {
      try {
        const hit = await redis.get(keyFor(hash))
        if (hit) return hit
      } catch {
        /* fall through to postgres */
      }
      const [row] = await db
        .select({ zhText: errorTranslations.zhText })
        .from(errorTranslations)
        .where(eq(errorTranslations.sourceHash, hash))
        .limit(1)
      if (!row?.zhText) return null
      await redis.set(keyFor(hash), row.zhText, 'EX', REDIS_TTL_SEC).catch(() => undefined)
      return row.zhText
    },
    async store(hash, source, zh) {
      await db
        .insert(errorTranslations)
        .values({ sourceHash: hash, sourceText: source, zhText: zh })
        .onConflictDoNothing({ target: errorTranslations.sourceHash })
      const [row] = await db
        .select({ zhText: errorTranslations.zhText })
        .from(errorTranslations)
        .where(eq(errorTranslations.sourceHash, hash))
        .limit(1)
      const saved = row?.zhText || zh
      await redis.set(keyFor(hash), saved, 'EX', REDIS_TTL_SEC).catch(() => undefined)
      return saved
    },
  }
}
