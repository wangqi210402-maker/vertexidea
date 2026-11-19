import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  EPHEMERAL_STORAGE_KEY,
  cycleShortcutSlot,
  readStoredEphemeral,
  replaceShortcutSlot,
  writeStoredEphemeral,
} from './slots.ts'

function memoryStorage(): Storage {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => {
      data.delete(key)
    },
    setItem: (key, value) => {
      data.set(key, value)
    },
  }
}

describe('imagegen ephemeral storage', () => {
  it('round-trips a known feature and drops anything else', () => {
    const storage = memoryStorage()
    assert.equal(readStoredEphemeral(storage), null)
    writeStoredEphemeral(storage, 'buyer-show')
    assert.equal(storage.getItem(EPHEMERAL_STORAGE_KEY), 'buyer-show')
    assert.equal(readStoredEphemeral(storage), 'buyer-show')
    storage.setItem(EPHEMERAL_STORAGE_KEY, 'nope')
    assert.equal(readStoredEphemeral(storage), null)
    writeStoredEphemeral(storage, null)
    assert.equal(storage.getItem(EPHEMERAL_STORAGE_KEY), null)
  })

  it('ignores a missing storage', () => {
    assert.equal(readStoredEphemeral(null), null)
    writeStoredEphemeral(null, 'white-bg')
  })
})

describe('replaceShortcutSlot', () => {
  const pins = [
    'one-to-one-replace',
    'product-set',
    'creative',
    'bg-replace',
  ] as const

  it('puts any catalog feature into the chosen slot and leaves the others', () => {
    assert.deepEqual(replaceShortcutSlot(pins, 2, 'buyer-show'), [
      'one-to-one-replace',
      'product-set',
      'buyer-show',
      'bg-replace',
    ])
    assert.deepEqual(replaceShortcutSlot(pins, 2, 'bg-replace'), [
      'one-to-one-replace',
      'product-set',
      'bg-replace',
      'bg-replace',
    ])
  })

  it('does not change the slot when it already holds that feature', () => {
    assert.deepEqual(replaceShortcutSlot(pins, 0, 'one-to-one-replace'), [...pins])
    assert.deepEqual(replaceShortcutSlot(pins, 4, 'white-bg'), [...pins])
  })
})

describe('cycleShortcutSlot', () => {
  const pins = [
    'one-to-one-replace',
    'product-set',
    'creative',
    'bg-replace',
  ] as const

  it('walks the full catalog and wraps, without moving the other slots', () => {
    assert.deepEqual(cycleShortcutSlot(pins, 3, 1), [
      'one-to-one-replace',
      'product-set',
      'creative',
      'buyer-show',
    ])
    assert.deepEqual(cycleShortcutSlot(pins, 3, -1), [
      'one-to-one-replace',
      'product-set',
      'creative',
      'creative',
    ])
    assert.deepEqual(cycleShortcutSlot(pins, 0, -1)[0], 'white-bg')
  })
})
