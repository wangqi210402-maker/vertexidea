import { describe, expect, it } from 'vitest'
import {
  modelWhitePoseBullId,
  modelWhitePoseBullIdCandidates,
} from './model-white-fanout.js'

describe('modelWhitePoseBullId', () => {
  it('joins without colons', () => {
    const id = modelWhitePoseBullId('job_1', 'standing')
    expect(id).toBe('job_1__model-white__standing')
    expect(id.includes(':')).toBe(false)
  })
})

describe('modelWhitePoseBullIdCandidates', () => {
  it('lists the new id first, then the legacy colon form', () => {
    expect(modelWhitePoseBullIdCandidates('job_1', 'standing')).toEqual([
      'job_1__model-white__standing',
      'job_1:model-white:standing',
    ])
  })
})
