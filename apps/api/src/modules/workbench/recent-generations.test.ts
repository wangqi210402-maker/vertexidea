import { describe, expect, it } from 'vitest'
import {
  recentGenerationQueryStart,
  selectRecentGenerationDay,
  shanghaiDayKey,
} from './recent-generations.js'

const morning = new Date('2026-11-25T01:54:00.000Z')

function at(iso: string) {
  return { createdAt: new Date(iso), id: iso }
}

describe('recent generation day', () => {
  it('keys Shanghai midnights on the local calendar day', () => {
    expect(shanghaiDayKey(new Date('2026-11-24T16:00:00.000Z'))).toBe('2026-11-25')
    expect(shanghaiDayKey(new Date('2026-11-24T15:59:00.000Z'))).toBe('2026-11-24')
    expect(recentGenerationQueryStart(morning).toISOString()).toBe(
      '2026-11-23T16:00:00.000Z',
    )
  })

  it('keeps every image from today once today has any', () => {
    const picked = selectRecentGenerationDay(
      [
        at('2026-11-25T01:00:00.000Z'),
        at('2026-11-24T07:03:00.000Z'),
        at('2026-11-24T05:41:00.000Z'),
      ],
      morning,
    )
    expect(picked.map((item) => item.id)).toEqual(['2026-11-25T01:00:00.000Z'])
  })

  it('uses the whole previous day when today has none', () => {
    const picked = selectRecentGenerationDay(
      [
        at('2026-11-24T07:03:00.000Z'),
        at('2026-11-24T05:41:00.000Z'),
        at('2026-11-23T02:00:00.000Z'),
      ],
      morning,
    )
    expect(picked.map((item) => item.id)).toEqual([
      '2026-11-24T07:03:00.000Z',
      '2026-11-24T05:41:00.000Z',
    ])
  })
})
