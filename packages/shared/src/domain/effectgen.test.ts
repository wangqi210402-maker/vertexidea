import { describe, expect, it } from 'vitest'
import {
  normalizeEffectgenResolution,
  parseEffectgenJobInput,
} from './effectgen.js'

describe('normalizeEffectgenResolution', () => {
  it('defaults to 2K when omitted', () => {
    expect(normalizeEffectgenResolution(undefined)).toBe('2K')
    expect(normalizeEffectgenResolution(null)).toBe('2K')
  })

  it('accepts 1K / 2K / 4K case-insensitively', () => {
    expect(normalizeEffectgenResolution('1k')).toBe('1K')
    expect(normalizeEffectgenResolution('2K')).toBe('2K')
    expect(normalizeEffectgenResolution('4K')).toBe('4K')
    expect(normalizeEffectgenResolution(' 4k ')).toBe('4K')
  })

  it('rejects unsupported tiers', () => {
    expect(() => normalizeEffectgenResolution('8K')).toThrow(/1K \/ 2K \/ 4K/)
    expect(() => normalizeEffectgenResolution('hd')).toThrow(/1K \/ 2K \/ 4K/)
  })
})

describe('parseEffectgenJobInput resolution', () => {
  const base = {
    effectImageUrls: ['https://example.com/effect.jpg'],
    productImageUrls: ['https://example.com/product.jpg'],
  }

  it('parses 4K resolution', () => {
    const parsed = parseEffectgenJobInput({ ...base, resolution: '4K' })
    expect(parsed.resolution).toBe('4K')
  })
})
