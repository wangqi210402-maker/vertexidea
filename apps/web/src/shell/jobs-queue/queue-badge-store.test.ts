import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  badgeStorageKey,
  readBadgePersisted,
  writeBadgePersisted,
  type BadgeStorage,
} from './queue-badge-store.ts'

function memoryStorage(): BadgeStorage & { dump: Map<string, string> } {
  const dump = new Map<string, string>()
  return {
    dump,
    getItem(key) {
      return dump.get(key) ?? null
    },
    setItem(key, value) {
      dump.set(key, value)
    },
  }
}

describe('badge store', () => {
  it('keeps each user in their own key', () => {
    const storage = memoryStorage()
    writeBadgePersisted(storage, 'user_a', {
      attentionIds: ['job_a'],
      ackedIds: ['job_seen'],
    })
    writeBadgePersisted(storage, 'user_b', {
      attentionIds: ['job_b'],
      ackedIds: [],
    })
    assert.deepEqual(readBadgePersisted(storage, 'user_a'), {
      attentionIds: ['job_a'],
      ackedIds: ['job_seen'],
    })
    assert.deepEqual(readBadgePersisted(storage, 'user_b').attentionIds, ['job_b'])
    assert.equal(storage.dump.has(badgeStorageKey('user_a')), true)
    assert.notEqual(badgeStorageKey('user_a'), badgeStorageKey('user_b'))
  })

  it('reads corrupt JSON as empty', () => {
    const storage = memoryStorage()
    storage.setItem(badgeStorageKey('user_a'), '{')
    assert.deepEqual(readBadgePersisted(storage, 'user_a'), {
      attentionIds: [],
      ackedIds: [],
    })
    storage.setItem(badgeStorageKey('user_a'), JSON.stringify({ attentionIds: 'nope' }))
    assert.deepEqual(readBadgePersisted(storage, 'user_a').attentionIds, [])
  })

  it('drops ids older than the cap', () => {
    const storage = memoryStorage()
    const attentionIds = Array.from({ length: 201 }, (_, i) => `job_${i}`)
    writeBadgePersisted(storage, 'user_a', { attentionIds, ackedIds: [] })
    const read = readBadgePersisted(storage, 'user_a')
    assert.equal(read.attentionIds.length, 200)
    assert.equal(read.attentionIds[0], 'job_1')
    assert.equal(read.attentionIds[199], 'job_200')
  })
})
