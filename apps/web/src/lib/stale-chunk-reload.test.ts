import assert from 'node:assert/strict'
import { describe, it, beforeEach, afterEach } from 'node:test'
import {
  STALE_CHUNK_RELOAD_COOLDOWN_MS,
  clearStaleChunkReloadFlag,
  isStaleChunkError,
  reloadForStaleChunk,
  tryBeginStaleChunkReload,
} from './stale-chunk-reload.ts'

const KEY = 'vi:stale-chunk-reload'

const memoryStore = new Map<string, string>()

function installSessionStub() {
  const stub = {
    getItem(k: string) {
      return memoryStore.has(k) ? memoryStore.get(k)! : null
    },
    setItem(k: string, v: string) {
      memoryStore.set(k, String(v))
    },
    removeItem(k: string) {
      memoryStore.delete(k)
    },
  }
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: stub,
  })
}

describe('isStaleChunkError', () => {
  it('detects Vite dynamic import failures', () => {
    assert.equal(
      isStaleChunkError(
        new Error(
          'Failed to fetch dynamically imported module: https://ddideo.com/assets/WalletPage-TDq8dJv8.js',
        ),
      ),
      true,
    )
    assert.equal(
      isStaleChunkError(new Error('Importing a module script failed.')),
      true,
    )
    assert.equal(
      isStaleChunkError(new Error('Loading chunk 12 failed.')),
      true,
    )
  })

  it('ignores unrelated errors', () => {
    assert.equal(isStaleChunkError(new Error('Network timeout')), false)
    assert.equal(isStaleChunkError(new TypeError('Failed to fetch')), false)
    assert.equal(isStaleChunkError(null), false)
  })
})

describe('stale chunk reload gate', () => {
  let reloadCalls = 0
  let originalLocation: Location | undefined

  beforeEach(() => {
    memoryStore.clear()
    clearStaleChunkReloadFlag()
    installSessionStub()
    reloadCalls = 0
    originalLocation = globalThis.location
    Object.defineProperty(globalThis, 'location', {
      configurable: true,
      value: {
        reload() {
          reloadCalls += 1
        },
      },
    })
  })

  afterEach(() => {
    clearStaleChunkReloadFlag()
    memoryStore.clear()
    if (originalLocation) {
      Object.defineProperty(globalThis, 'location', {
        configurable: true,
        value: originalLocation,
      })
    }
  })

  it('allows only one automatic reload inside the cooldown window', () => {
    const t0 = 1_000_000
    assert.equal(tryBeginStaleChunkReload(t0), true)
    assert.equal(memoryStore.get(KEY), String(t0))
    assert.equal(
      tryBeginStaleChunkReload(t0 + STALE_CHUNK_RELOAD_COOLDOWN_MS - 1),
      false,
    )
    assert.equal(
      tryBeginStaleChunkReload(t0 + STALE_CHUNK_RELOAD_COOLDOWN_MS),
      true,
    )
  })

  it('clear resets the gate immediately', () => {
    assert.equal(tryBeginStaleChunkReload(1_000), true)
    clearStaleChunkReloadFlag()
    assert.equal(memoryStore.has(KEY), false)
    assert.equal(tryBeginStaleChunkReload(1_001), true)
  })

  it('reloadForStaleChunk only fires for chunk errors and respects cooldown', () => {
    assert.equal(reloadForStaleChunk(new Error('boom')), false)
    assert.equal(reloadCalls, 0)

    assert.equal(
      reloadForStaleChunk(
        new Error(
          'Failed to fetch dynamically imported module: https://x/a.js',
        ),
      ),
      true,
    )
    assert.equal(reloadCalls, 1)

    assert.equal(
      reloadForStaleChunk(
        new Error(
          'Failed to fetch dynamically imported module: https://x/b.js',
        ),
      ),
      false,
    )
    assert.equal(reloadCalls, 1)
  })
})
