import { describe, expect, it } from 'vitest'
import {
  whiteBgAngleBullId,
  whiteBgAngleBullIdCandidates,
  whiteBgFanoutPresence,
} from './white-bg-fanout.js'

describe('whiteBgFanoutPresence', () => {
  it('leaves legacy jobs alone when no angle message exists', () => {
    expect(whiteBgFanoutPresence(['absent', 'absent'])).toBeNull()
  })

  it('reports a waiting angle so a finished recognition message is not settled', () => {
    expect(whiteBgFanoutPresence(['completed', 'waiting', 'absent'])).toBe(
      'waiting',
    )
  })

  it('keeps the parent in flight after children complete but before the claim', () => {
    expect(whiteBgFanoutPresence(['completed', 'completed'])).toBe('active')
  })
})

describe('whiteBgAngleBullId', () => {
  it('keeps the database job id, angle, and round without colons', () => {
    expect(whiteBgAngleBullId('job_1', 'sole')).toBe(
      'job_1__white-bg__sole__r1',
    )
    expect(whiteBgAngleBullId('job_1', 'sole', 3)).toBe(
      'job_1__white-bg__sole__r3',
    )
    expect(whiteBgAngleBullId('job_1', 'sole', 3).includes(':')).toBe(false)
  })
})

describe('whiteBgAngleBullIdCandidates', () => {
  it('lists the new id first, then legacy colon forms', () => {
    expect(whiteBgAngleBullIdCandidates('job_1', 'sole', 2)).toEqual([
      'job_1__white-bg__sole__r2',
      'job_1:white-bg:sole:r2',
      'job_1:white-bg:sole',
    ])
  })
})
