import { describe, expect, it } from 'vitest'
import { shanghaiToday } from './overview.js'

describe('shanghaiToday', () => {
  it('keeps the Shanghai calendar day through 23:59 and rolls at midnight', () => {
    const before = shanghaiToday(new Date('2026-11-21T15:59:00Z'))
    expect(before.day).toBe('2026-11-21')
    expect(before.start.toISOString()).toBe('2026-11-20T16:00:00.000Z')

    expect(shanghaiToday(new Date('2026-11-21T16:00:00Z')).day).toBe('2026-11-22')
  })
})
