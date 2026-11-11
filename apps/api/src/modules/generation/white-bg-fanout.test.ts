import { describe, expect, it } from 'vitest'
import {
  whiteBgAngleBullId,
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
  it('keeps the database job id, angle, and round in the queue id', () => {
    expect(whiteBgAngleBullId('job_1', 'sole')).toBe('job_1:white-bg:sole:r1')
    expect(whiteBgAngleBullId('job_1', 'sole', 3)).toBe(
      'job_1:white-bg:sole:r3',
    )
  })
})
