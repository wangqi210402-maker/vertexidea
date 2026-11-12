import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  EXECUTING_JOB_STATUSES,
  PROBLEM_JOB_STATUSES,
  acknowledgeBadge,
  capIds,
  emptyBadgeMemory,
  reduceQueueBadge,
  type BadgeMemory,
  type BadgeSnapshot,
} from './queue-badge.ts'

function snap(patch: Partial<BadgeSnapshot> = {}): BadgeSnapshot {
  return {
    executingTotal: 0,
    executingIds: [],
    problemIds: [],
    onJobsPage: false,
    acknowledge: false,
    ...patch,
  }
}

function after(memory: BadgeMemory, patch: Partial<BadgeSnapshot>) {
  return reduceQueueBadge(memory, snap(patch))
}

describe('reduceQueueBadge', () => {
  it('ignores historical problems on the first snapshot', () => {
    const result = after(emptyBadgeMemory(), {
      executingTotal: 0,
      problemIds: ['old_partial', 'old_failed'],
    })
    assert.deepEqual(result.badge, { tone: 'idle', count: 0 })
    assert.deepEqual(result.memory.attentionIds, [])
    assert.equal(result.memory.primed, true)
  })

  it('uses the executing total and does not alert problems already present', () => {
    const result = after(emptyBadgeMemory(), {
      executingTotal: 4,
      executingIds: ['a', 'b'],
      problemIds: ['old_partial'],
    })
    assert.deepEqual(result.badge, { tone: 'executing', count: 4 })
    assert.deepEqual(result.memory.watchedIds, ['a', 'b'])
    assert.deepEqual(result.memory.attentionIds, [])
    assert.equal(EXECUTING_JOB_STATUSES.includes('partial'), false)
    assert.equal(PROBLEM_JOB_STATUSES.includes('partial'), true)
  })

  it('keeps the dark count while a watched job fails and another still runs', () => {
    const primed = after(emptyBadgeMemory(), {
      executingTotal: 2,
      executingIds: ['a', 'b'],
    }).memory
    const result = after(primed, {
      executingTotal: 1,
      executingIds: ['b'],
      problemIds: ['a'],
    })
    assert.deepEqual(result.badge, { tone: 'executing', count: 1 })
    assert.deepEqual(result.memory.attentionIds, ['a'])
  })

  it('goes idle when the last watched job succeeds', () => {
    const primed = after(emptyBadgeMemory(), {
      executingTotal: 1,
      executingIds: ['a'],
    }).memory
    const result = after(primed, {
      executingTotal: 0,
      problemIds: ['historical'],
    })
    assert.deepEqual(result.badge, { tone: 'idle', count: 0 })
    assert.deepEqual(result.memory.attentionIds, [])
  })

  it('turns red for partial, failed, and cancelled after the wave ends', () => {
    let memory = after(emptyBadgeMemory(), {
      executingTotal: 3,
      executingIds: ['p', 'f', 'c'],
    }).memory
    memory = after(memory, {
      executingTotal: 2,
      executingIds: ['f', 'c'],
      problemIds: ['p'],
    }).memory
    memory = after(memory, {
      executingTotal: 1,
      executingIds: ['c'],
      problemIds: ['p', 'f'],
    }).memory
    const result = after(memory, {
      executingTotal: 0,
      problemIds: ['p', 'f', 'c'],
    })
    assert.deepEqual(result.badge, { tone: 'attention', count: 3 })
    assert.deepEqual(result.memory.attentionIds, ['p', 'f', 'c'])
  })

  it('records a failed event while the list still shows the job as executing', () => {
    const primed = after(emptyBadgeMemory(), {
      executingTotal: 1,
      executingIds: ['a'],
    }).memory
    const mid = after(primed, {
      executingTotal: 1,
      executingIds: ['a'],
      failedEventIds: ['a'],
    })
    assert.deepEqual(mid.badge, { tone: 'executing', count: 1 })
    assert.deepEqual(mid.memory.attentionIds, ['a'])
    const done = after(mid.memory, { executingTotal: 0, problemIds: ['a'] })
    assert.deepEqual(done.badge, { tone: 'attention', count: 1 })
  })

  it('does not bring back an acknowledged id, and does alert a later failure', () => {
    const failed = after(
      after(emptyBadgeMemory(), {
        executingTotal: 1,
        executingIds: ['old'],
      }).memory,
      { executingTotal: 0, problemIds: ['old'] },
    )
    const acked = acknowledgeBadge(failed.memory, 0)
    assert.deepEqual(acked.badge, { tone: 'idle', count: 0 })

    const again = after(acked.memory, {
      executingTotal: 0,
      problemIds: ['old'],
    })
    assert.deepEqual(again.badge, { tone: 'idle', count: 0 })

    const started = after(acked.memory, {
      executingTotal: 1,
      executingIds: ['new'],
    })
    const next = after(started.memory, {
      executingTotal: 0,
      problemIds: ['old', 'new'],
    })
    assert.deepEqual(next.badge, { tone: 'attention', count: 1 })
    assert.deepEqual(next.memory.attentionIds, ['new'])
  })

  it('acks a new problem in the same snapshot when the jobs page is open', () => {
    const primed = after(emptyBadgeMemory(), {
      executingTotal: 1,
      executingIds: ['a'],
    }).memory
    const result = after(primed, {
      executingTotal: 0,
      problemIds: ['a'],
      onJobsPage: true,
    })
    assert.deepEqual(result.badge, { tone: 'idle', count: 0 })
    assert.deepEqual(result.memory.attentionIds, [])
    assert.deepEqual(result.memory.ackedIds, ['a'])
  })

  it('keeps a stored red count across the baseline poll', () => {
    const memory: BadgeMemory = {
      primed: false,
      watchedIds: [],
      attentionIds: ['saved'],
      ackedIds: [],
    }
    const result = after(memory, {
      executingTotal: 0,
      problemIds: ['historical', 'saved'],
    })
    assert.deepEqual(result.badge, { tone: 'attention', count: 1 })
    assert.deepEqual(result.memory.attentionIds, ['saved'])
  })

  it('hides stored attention while something is still executing', () => {
    const memory: BadgeMemory = {
      primed: true,
      watchedIds: ['run'],
      attentionIds: ['saved'],
      ackedIds: [],
    }
    const result = after(memory, {
      executingTotal: 1,
      executingIds: ['run'],
    })
    assert.deepEqual(result.badge, { tone: 'executing', count: 1 })
    assert.deepEqual(result.memory.attentionIds, ['saved'])
  })
})

describe('capIds', () => {
  it('drops older ids and keeps the latest occurrence', () => {
    assert.deepEqual(capIds(['a', 'b', 'a'], 2), ['b', 'a'])
    const many = Array.from({ length: 201 }, (_, i) => `job_${i}`)
    const capped = capIds(many, 200)
    assert.equal(capped.length, 200)
    assert.equal(capped[0], 'job_1')
    assert.equal(capped[199], 'job_200')
  })
})
