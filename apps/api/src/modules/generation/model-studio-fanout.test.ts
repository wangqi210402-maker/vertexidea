import { describe, expect, it } from 'vitest'
import {
  modelStudioFanoutPresence,
  modelStudioStillBullId,
  modelStudioStillBullIdCandidates,
} from './model-studio-fanout.js'

describe('modelStudioStillBullId', () => {
  it('joins without colons', () => {
    const id = modelStudioStillBullId('job_1', 2)
    expect(id).toBe('job_1__model-studio__2')
    expect(id.includes(':')).toBe(false)
  })
})

describe('modelStudioStillBullIdCandidates', () => {
  it('lists the new id first, then the legacy colon form', () => {
    expect(modelStudioStillBullIdCandidates('job_1', 0)).toEqual([
      'job_1__model-studio__0',
      'job_1:model-studio:0',
    ])
  })
})

describe('modelStudioFanoutPresence', () => {
  it('ignores a parent whose children are not queued yet', () => {
    expect(modelStudioFanoutPresence(['absent', 'absent'])).toBeNull()
  })

  it('stays active while any still is waiting', () => {
    expect(modelStudioFanoutPresence(['completed', 'waiting'])).toBe('waiting')
  })
})
