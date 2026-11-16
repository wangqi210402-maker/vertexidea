import { describe, expect, it } from 'vitest'
import { bullCustomJobId } from './bull-custom-id.js'

describe('bullCustomJobId', () => {
  it('joins parts with __ and never includes a colon', () => {
    const id = bullCustomJobId('job_1', 'white-bg', 'sole', 'r1')
    expect(id).toBe('job_1__white-bg__sole__r1')
    expect(id.includes(':')).toBe(false)
  })

  it('rejects any part that contains a colon', () => {
    expect(() => bullCustomJobId('job_1', 'white:bg', 'sole')).toThrow(
      /cannot contain ':'/,
    )
  })

  it('rejects integer-shaped ids', () => {
    expect(() => bullCustomJobId('42')).toThrow(/cannot be integers/)
  })

  it('rejects empty input', () => {
    expect(() => bullCustomJobId('  ', '')).toThrow(/at least one/)
  })
})
