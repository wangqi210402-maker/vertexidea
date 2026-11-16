import { describe, expect, it, vi } from 'vitest'
import { upstreamErrorDetail } from '../channels/upstream-error.js'
import {
  acceptTranslation,
  bindFailureLocalizer,
  failureNeedsTranslation,
  localizeFailureForUser,
  localizeFailureMessage,
  normalizeFailureSource,
  type TranslationMemory,
} from './error-localize.js'

function memoryOf(seed: Record<string, string> = {}): TranslationMemory & {
  saved: Array<{ hash: string; source: string; zh: string }>
} {
  const rows = new Map(Object.entries(seed))
  const saved: Array<{ hash: string; source: string; zh: string }> = []
  return {
    saved,
    async load(hash) {
      return rows.get(hash) ?? null
    },
    async store(hash, source, zh) {
      rows.set(hash, zh)
      saved.push({ hash, source, zh })
      return zh
    },
  }
}

describe('upstreamErrorDetail', () => {
  it('reads the upstream message and drops urls', () => {
    const body = JSON.stringify({
      error: {
        message:
          'The warning prompt or uploaded images violated the rules. See https://cdn.example/a.mp4',
        type: 'upstream_error',
        code: 400,
      },
    })
    expect(upstreamErrorDetail(body)).toBe(
      'The warning prompt or uploaded images violated the rules. See',
    )
  })
})

describe('localizeFailureMessage', () => {
  it('leaves Chinese text alone', async () => {
    const translate = vi.fn(async () => '不会调用')
    const memory = memoryOf()
    const out = await localizeFailureMessage('请上传参考视频', {
      memory,
      translate,
    })
    expect(out).toBe('请上传参考视频')
    expect(translate).not.toHaveBeenCalled()
    expect(failureNeedsTranslation('请上传参考视频')).toBe(false)
  })

  it('returns a remembered translation without calling DeepSeek', async () => {
    const source =
      'The warning prompt or uploaded images violated the rules.'
    const { failureSourceHash } = await import('./error-localize.js')
    const hash = failureSourceHash(normalizeFailureSource(source))
    const translate = vi.fn(async () => '不应再译')
    const out = await localizeFailureMessage(source, {
      memory: memoryOf({ [hash]: '提示词或上传内容违反了平台规则。' }),
      translate,
    })
    expect(out).toBe('提示词或上传内容违反了平台规则。')
    expect(translate).not.toHaveBeenCalled()
  })

  it('translates a new error once and remembers it', async () => {
    const translate = vi.fn(
      async () => '提示词或上传内容违反了平台规则。',
    )
    const memory = memoryOf()
    const source =
      'The warning prompt or uploaded images violated the rules.'
    const first = await localizeFailureMessage(source, { memory, translate })
    const second = await localizeFailureMessage(source, { memory, translate })
    expect(first).toBe('提示词或上传内容违反了平台规则。')
    expect(second).toBe(first)
    expect(translate).toHaveBeenCalledTimes(1)
    expect(memory.saved).toHaveLength(1)
  })

  it('keeps the original when DeepSeek fails', async () => {
    const translate = vi.fn(async () => {
      throw new Error('deepseek not routable')
    })
    const memory = memoryOf()
    const source = 'The warning prompt or uploaded images violated the rules.'
    const out = await localizeFailureMessage(source, { memory, translate })
    expect(out).toBe(source)
    expect(memory.saved).toHaveLength(0)
    expect(acceptTranslation('still english')).toBeNull()
  })
})

describe('localizeFailureForUser', () => {
  it('uses the worker binding and otherwise returns the message', async () => {
    expect(await localizeFailureForUser('provider exploded')).toBe(
      'provider exploded',
    )
    bindFailureLocalizer(async () => '上游拒绝了这次内容')
    try {
      expect(await localizeFailureForUser('provider exploded')).toBe(
        '上游拒绝了这次内容',
      )
    } finally {
      bindFailureLocalizer(null)
    }
  })
})
