import { describe, expect, it } from 'vitest'
import {
  EFFECT_STILL_MAX_INPUT_IMAGES,
  normalizeEffectgenResolution,
  normalizeEffectgenSwapMode,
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

describe('normalizeEffectgenSwapMode', () => {
  it('defaults to shoes', () => {
    expect(normalizeEffectgenSwapMode(undefined)).toBe('shoes')
    expect(normalizeEffectgenSwapMode(null)).toBe('shoes')
  })

  it('accepts shoes / smart / combo', () => {
    expect(normalizeEffectgenSwapMode('shoes')).toBe('shoes')
    expect(normalizeEffectgenSwapMode('smart')).toBe('smart')
    expect(normalizeEffectgenSwapMode('combo')).toBe('combo')
  })

  it('rejects unknown modes', () => {
    expect(() => normalizeEffectgenSwapMode('other')).toThrow(/换装模式/)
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

  it('defaults swapMode to shoes', () => {
    expect(parseEffectgenJobInput(base).swapMode).toBe('shoes')
  })

  it('requires two product images for combo', () => {
    expect(() =>
      parseEffectgenJobInput({ ...base, swapMode: 'combo' }),
    ).toThrow(/组合商品替换/)
    const parsed = parseEffectgenJobInput({
      ...base,
      swapMode: 'combo',
      productImageUrls: [
        'https://example.com/a.jpg',
        'https://example.com/b.jpg',
      ],
    })
    expect(parsed.swapMode).toBe('combo')
  })

  it('rejects when input images exceed Banana still cap', () => {
    const products = Array.from(
      { length: EFFECT_STILL_MAX_INPUT_IMAGES },
      (_, i) => `https://example.com/p${i}.jpg`,
    )
    expect(() =>
      parseEffectgenJobInput({
        effectImageUrls: ['https://example.com/effect.jpg'],
        productImageUrls: products,
      }),
    ).toThrow(/超过当前生图模型上限/)
  })
})

describe('parseEffectgenJobInput userPrompt', () => {
  const base = {
    effectImageUrls: ['https://example.com/effect.jpg'],
    productImageUrls: ['https://example.com/product.jpg'],
  }

  it('omits blank userPrompt', () => {
    expect(parseEffectgenJobInput(base).userPrompt).toBeUndefined()
    expect(
      parseEffectgenJobInput({ ...base, userPrompt: '   ' }).userPrompt,
    ).toBeUndefined()
  })

  it('maps prompt alias to userPrompt', () => {
    expect(
      parseEffectgenJobInput({ ...base, prompt: '强调鞋面光泽' }).userPrompt,
    ).toBe('强调鞋面光泽')
  })
})
