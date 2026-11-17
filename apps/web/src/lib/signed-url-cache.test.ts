import assert from 'node:assert/strict'
import { describe, it, beforeEach } from 'node:test'
import {
  clearSignedUrlCache,
  forgetSignedMediaUrl,
  isSignedUrlFresh,
  parseSignedUrlExpiryMs,
  reloadSignedUrlCache,
  resolveSignedMediaUrl,
  signedUrlCacheSize,
} from './signed-url-cache.js'

function amzUrl(date: string, expiresSec: number, sig: string): string {
  return `https://shore-storage.tos-s3-cn-beijing.volces.com/k.jpg?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=x&X-Amz-Date=${date}&X-Amz-Expires=${expiresSec}&X-Amz-SignedHeaders=host&X-Amz-Signature=${sig}`
}

describe('parseSignedUrlExpiryMs', () => {
  it('parses X-Amz-Date + X-Amz-Expires', () => {
    const url = amzUrl('20240101T120000Z', 900, 'aaa')
    assert.equal(
      parseSignedUrlExpiryMs(url),
      Date.UTC(2024, 0, 1, 12, 0, 0) + 900_000,
    )
  })

  it('returns null without amz params', () => {
    assert.equal(parseSignedUrlExpiryMs('https://example.com/a.jpg'), null)
  })
})

describe('isSignedUrlFresh', () => {
  it('is true for data/blob and unknown expiry', () => {
    assert.equal(isSignedUrlFresh('data:video/mp4;base64,aa'), true)
    assert.equal(isSignedUrlFresh('https://example.com/a.mp4'), true)
  })

  it('is false near or past expiry', () => {
    const start = Date.UTC(2024, 0, 1, 12, 0, 0)
    const url = amzUrl('20240101T120000Z', 900, 'sig')
    assert.equal(isSignedUrlFresh(url, start), true)
    assert.equal(isSignedUrlFresh(url, start + 850_000), false)
    assert.equal(isSignedUrlFresh(url, start + 901_000), false)
  })
})

describe('resolveSignedMediaUrl', () => {
  beforeEach(() => {
    clearSignedUrlCache()
  })

  it('returns null for empty fresh url', () => {
    assert.equal(resolveSignedMediaUrl('org/a.jpg', null), null)
    assert.equal(resolveSignedMediaUrl('org/a.jpg', '  '), null)
  })

  it('passes through when objectKey missing', () => {
    assert.equal(resolveSignedMediaUrl(null, 'https://x/a'), 'https://x/a')
  })

  it('reuses cached url within ttl skew', () => {
    const t0 = Date.UTC(2024, 0, 1, 12, 0, 0)
    const first = amzUrl('20240101T120000Z', 900, 'sig1')
    const second = amzUrl('20240101T120000Z', 900, 'sig2')
    assert.equal(resolveSignedMediaUrl('org/a.jpg', first, t0), first)
    assert.equal(
      resolveSignedMediaUrl('org/a.jpg', second, t0 + 60_000),
      first,
    )
    assert.equal(signedUrlCacheSize(), 1)
  })

  it('refreshes when within skew of expiry', () => {
    const start = Date.UTC(2024, 0, 1, 12, 0, 0)
    const first = amzUrl('20240101T120000Z', 900, 'sig1')
    const next = amzUrl('20240101T121400Z', 900, 'sig2')
    assert.equal(resolveSignedMediaUrl('org/a.jpg', first, start), first)
    // 900s TTL, 60s skew → refresh at start + 840s
    const nearExpiry = start + 850_000
    assert.equal(resolveSignedMediaUrl('org/a.jpg', next, nearExpiry), next)
  })

  it('forget drops a pinned url so the next signature is used', () => {
    const t0 = Date.UTC(2024, 0, 1, 12, 0, 0)
    const first = amzUrl('20240101T120000Z', 900, 'sig1')
    const second = amzUrl('20240101T120100Z', 900, 'sig2')
    assert.equal(resolveSignedMediaUrl('org/a.jpg', first, t0), first)
    forgetSignedMediaUrl('org/a.jpg')
    assert.equal(resolveSignedMediaUrl('org/a.jpg', second, t0 + 1_000), second)
  })

  it('does not memo data urls into object-key map as signed', () => {
    const data = 'data:image/png;base64,aaa'
    assert.equal(resolveSignedMediaUrl('org/a.jpg', data), data)
    assert.equal(signedUrlCacheSize(), 0)
  })

  it('keeps the pin across a reload until the signature is near expiry', () => {
    const mem = new Map<string, string>()
    const previous = globalThis.localStorage
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => mem.get(key) ?? null,
        setItem: (key: string, value: string) => {
          mem.set(key, value)
        },
        removeItem: (key: string) => {
          mem.delete(key)
        },
      },
    })
    try {
      clearSignedUrlCache()
      const t0 = Date.UTC(2024, 0, 1, 12, 0, 0)
      const first = amzUrl('20240101T120000Z', 900, 'sig1')
      const second = amzUrl('20240101T120100Z', 900, 'sig2')
      assert.equal(resolveSignedMediaUrl('org/a.jpg', first, t0), first)
      assert.equal(mem.has('vi.signed-url.v1'), true)

      reloadSignedUrlCache()
      assert.equal(signedUrlCacheSize(), 0)
      assert.equal(
        resolveSignedMediaUrl('org/a.jpg', second, t0 + 1_000),
        first,
      )

      forgetSignedMediaUrl('org/a.jpg')
      reloadSignedUrlCache()
      assert.equal(
        resolveSignedMediaUrl('org/a.jpg', second, t0 + 2_000),
        second,
      )
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: previous,
      })
      clearSignedUrlCache()
    }
  })
})
