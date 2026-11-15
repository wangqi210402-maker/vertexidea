import assert from 'node:assert/strict'
import { describe, it, beforeEach } from 'node:test'
import {
  clearMediaSignPairCache,
  ensureMediaSignPairs,
  ensureMediaSignPairsUntilThumb,
  getMediaPair,
  mediaSignPairCacheSize,
  type SignMediaGetsFn,
} from './media-sign-pair.js'

function amzUrl(
  date: string,
  expiresSec: number,
  path: string,
  sig: string,
): string {
  return `https://shore-storage.tos-s3-cn-beijing.volces.com/${path}?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=x&X-Amz-Date=${date}&X-Amz-Expires=${expiresSec}&X-Amz-SignedHeaders=host&X-Amz-Signature=${sig}`
}

describe('media-sign-pair', () => {
  beforeEach(() => {
    clearMediaSignPairCache()
  })

  it('getMediaPair returns null when empty or missing', () => {
    assert.equal(getMediaPair(null), null)
    assert.equal(getMediaPair('org/a.jpg'), null)
  })

  it('ensureMediaSignPairs fills cache atomically and reuses within ttl', async () => {
    const t0 = Date.UTC(2024, 0, 1, 12, 0, 0)
    const key = 'org_demo/proj_demo/assets/upl_1.jpg'
    const url = amzUrl('20240101T120000Z', 900, key, 'sig1')
    const thumb = amzUrl(
      '20240101T120000Z',
      900,
      'org_demo/proj_demo/assets/upl_1.thumb.webp',
      'th1',
    )

    let calls = 0
    const sign: SignMediaGetsFn = async (_token, keys) => {
      calls += 1
      assert.deepEqual(keys, [key])
      return { items: [{ objectKey: key, url, thumbUrl: thumb }] }
    }

    const first = await ensureMediaSignPairs('tok', [key], t0, sign)
    assert.equal(first.get(key)?.url, url)
    assert.equal(first.get(key)?.thumbUrl, thumb)
    assert.equal(mediaSignPairCacheSize(), 1)
    assert.equal(calls, 1)

    const second = await ensureMediaSignPairs('tok', [key], t0 + 60_000, sign)
    assert.equal(second.get(key)?.url, url)
    assert.equal(getMediaPair(key, t0 + 60_000)?.thumbUrl, thumb)
    assert.equal(calls, 1)
  })

  it('re-signs when pair is near expiry', async () => {
    const start = Date.UTC(2024, 0, 1, 12, 0, 0)
    const key = 'org/a.jpg'
    const firstUrl = amzUrl('20240101T120000Z', 900, key, 'sig1')
    const nextUrl = amzUrl('20240101T121500Z', 900, key, 'sig2')
    let calls = 0
    const sign: SignMediaGetsFn = async () => {
      calls += 1
      const url = calls === 1 ? firstUrl : nextUrl
      return { items: [{ objectKey: key, url, thumbUrl: null }] }
    }

    await ensureMediaSignPairs('tok', [key], start, sign)
    const nearExpiry = start + 850_000
    const refreshed = await ensureMediaSignPairs('tok', [key], nearExpiry, sign)
    assert.equal(refreshed.get(key)?.url, nextUrl)
    assert.equal(calls, 2)
  })

  it('re-signs when cached thumbUrl is null so posters can self-heal', async () => {
    const t0 = Date.UTC(2024, 0, 1, 12, 0, 0)
    const key = 'templates/video/V030.mp4'
    const url = amzUrl('20240101T120000Z', 900, key, 'sig1')
    const thumb = amzUrl(
      '20240101T120000Z',
      900,
      'templates/video/V030.webp',
      'th1',
    )
    let calls = 0
    const sign: SignMediaGetsFn = async () => {
      calls += 1
      return {
        items: [
          {
            objectKey: key,
            url,
            thumbUrl: calls === 1 ? null : thumb,
          },
        ],
      }
    }

    const first = await ensureMediaSignPairs('tok', [key], t0, sign)
    assert.equal(first.get(key)?.thumbUrl, null)
    assert.equal(calls, 1)

    const second = await ensureMediaSignPairs('tok', [key], t0 + 5_000, sign)
    assert.equal(second.get(key)?.thumbUrl, thumb)
    assert.equal(calls, 2)

    const third = await ensureMediaSignPairs('tok', [key], t0 + 10_000, sign)
    assert.equal(third.get(key)?.thumbUrl, thumb)
    assert.equal(calls, 2)
  })

  it('ensureMediaSignPairsUntilThumb retries until thumb appears', async () => {
    const t0 = Date.UTC(2024, 0, 1, 12, 0, 0)
    const key = 'org/a.jpg'
    const url = amzUrl('20240101T120000Z', 900, key, 'sig1')
    const thumb = amzUrl(
      '20240101T120000Z',
      900,
      'org/a.thumb.webp',
      'th1',
    )
    let calls = 0
    const sign: SignMediaGetsFn = async () => {
      calls += 1
      return {
        items: [
          {
            objectKey: key,
            url,
            thumbUrl: calls >= 3 ? thumb : null,
          },
        ],
      }
    }

    const out = await ensureMediaSignPairsUntilThumb('tok', [key], {
      attempts: 4,
      delaysMs: [1, 1, 1],
      nowMs: t0,
      sign,
    })
    assert.equal(out.get(key)?.thumbUrl, thumb)
    assert.equal(calls, 3)
  })
})
