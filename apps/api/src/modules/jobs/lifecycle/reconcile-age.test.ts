import { describe, expect, it } from 'vitest'
import { missingJobAgeMs } from './reconcile.js'

describe('missingJobAgeMs', () => {
  it('uses the redis beat when the worker has touched the job', () => {
    expect(
      missingJobAgeMs({
        now: 10_000,
        beatAt: 8_000,
        createdAt: 1_000,
      }),
    ).toBe(2_000)
  })

  it('falls back to the durable enqueue time when there is no beat', () => {
    expect(
      missingJobAgeMs({
        now: 10_000,
        beatAt: null,
        createdAt: 4_000,
      }),
    ).toBe(6_000)
  })
})
