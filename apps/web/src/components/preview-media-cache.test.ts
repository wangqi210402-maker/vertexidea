import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { createPreviewMediaCache } from './preview-media-cache.js'
import { previewGate } from './preview-gate.js'

function fakeVideo(): HTMLVideoElement {
  const pause = mock.fn()
  const load = mock.fn()
  const remove = mock.fn()
  const el = {
    muted: true,
    defaultMuted: true,
    playsInline: true,
    loop: true,
    preload: 'auto',
    src: '',
    currentTime: 0,
    pause,
    load,
    remove,
    removeAttribute(name: string) {
      if (name === 'src') this.src = ''
    },
    setAttribute: mock.fn(),
    _pause: pause,
    _remove: remove,
  }
  return el as unknown as HTMLVideoElement
}

describe('previewMediaCache', () => {
  it('reuses the same element on acquire hit', () => {
    const cache = createPreviewMediaCache({
      maxEntries: 2,
      createVideo: fakeVideo,
    })
    const a = cache.acquire('https://cdn.example/a.mp4')
    const b = cache.acquire('https://cdn.example/a.mp4')
    assert.equal(a, b)
    assert.equal(cache.size(), 1)
    cache.clear()
  })

  it('evicts oldest when over capacity', () => {
    let t = 0
    const cache = createPreviewMediaCache({
      maxEntries: 2,
      createVideo: fakeVideo,
      now: () => ++t,
    })
    const v1 = cache.acquire('u1') as HTMLVideoElement & {
      _remove: ReturnType<typeof mock.fn>
    }
    cache.acquire('u2')
    cache.acquire('u3')
    assert.equal(cache.has('u1'), false)
    assert.equal(cache.has('u2'), true)
    assert.equal(cache.has('u3'), true)
    assert.equal(v1._remove.mock.callCount(), 1)
    cache.clear()
  })

  it('soft-releases then idle-evicts', async () => {
    const cache = createPreviewMediaCache({
      maxEntries: 4,
      idleEvictMs: 40,
      createVideo: fakeVideo,
    })
    const v = cache.acquire('warm.mp4') as HTMLVideoElement & {
      _pause: ReturnType<typeof mock.fn>
    }
    cache.releasePlay('warm.mp4')
    assert.equal(v._pause.mock.callCount(), 1)
    assert.equal(cache.has('warm.mp4'), true)
    await new Promise((r) => setTimeout(r, 60))
    assert.equal(cache.has('warm.mp4'), false)
  })
})

describe('previewGate', () => {
  afterEach(() => {
    const active = previewGate.getActive()
    if (active) previewGate.release(active)
  })

  it('keeps a single active claim', () => {
    const seen: Array<string | null> = []
    const unsub = previewGate.subscribe((id) => seen.push(id))
    previewGate.claim('a')
    previewGate.claim('b')
    assert.equal(previewGate.getActive(), 'b')
    assert.equal(previewGate.isActive('a'), false)
    previewGate.release('b')
    assert.equal(previewGate.getActive(), null)
    unsub()
    assert.deepEqual(seen, ['a', 'b', null])
  })
})
