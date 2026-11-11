import { describe, expect, it } from 'vitest'
import { APP_VERSION, RELEASE_KEEP, releaseDiffers, releasesToDelete } from './release.js'

describe('releaseDiffers', () => {
  it('treats the same publish as current', () => {
    expect(releaseDiffers(APP_VERSION, APP_VERSION)).toBe(false)
    expect(releaseDiffers(' 0.1.0+a ', '0.1.0+a')).toBe(false)
  })

  it('notices a newer publish that keeps the same product version', () => {
    expect(releaseDiffers('0.1.0+20261111T0115', '0.1.0+20261111T0900')).toBe(
      true,
    )
  })
})

describe('RELEASE_KEEP', () => {
  it('keeps three directories for rollback', () => {
    expect(RELEASE_KEEP).toBe(3)
  })
})

describe('releasesToDelete', () => {
  it('drops only names older than the newest three and never the live one', () => {
    expect(
      releasesToDelete(['r4', 'r3', 'r2', 'r1'], 'r4'),
    ).toEqual(['r1'])
    expect(releasesToDelete(['r2', 'r1'], 'r1')).toEqual([])
    expect(releasesToDelete(['r3', 'r2', 'r1'], 'r1')).toEqual([])
  })
})
