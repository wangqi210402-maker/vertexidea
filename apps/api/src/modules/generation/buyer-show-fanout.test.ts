import { describe, expect, it } from 'vitest'
import {
  buyerShowShotBullId,
  buyerShowShotBullIdCandidates,
} from './buyer-show-fanout.js'

describe('buyerShowShotBullId', () => {
  it('joins without colons', () => {
    const id = buyerShowShotBullId('job_1', '1')
    expect(id).toBe('job_1__buyer-show__1')
    expect(id.includes(':')).toBe(false)
  })
})

describe('buyerShowShotBullIdCandidates', () => {
  it('lists the new id first, then the legacy colon form', () => {
    expect(buyerShowShotBullIdCandidates('job_1', '1')).toEqual([
      'job_1__buyer-show__1',
      'job_1:buyer-show:1',
    ])
  })
})
