import { describe, expect, it } from 'vitest'
import {
  EFFECT_STILL_MAX_INPUT_IMAGES,
  listEffectgenDetailSlots,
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

  it('accepts only 1 output still', () => {
    expect(parseEffectgenJobInput(base).count).toBe(1)
    expect(parseEffectgenJobInput({ ...base, count: 1 }).count).toBe(1)
    expect(() => parseEffectgenJobInput({ ...base, count: 2 })).toThrow(
      /仅支持 1/,
    )
  })

  it('defaults swapMode to shoes', () => {
    expect(parseEffectgenJobInput(base).swapMode).toBe('shoes')
  })

  it('accepts a garment without a product image', () => {
    const parsed = parseEffectgenJobInput({
      effectImageUrls: ['https://example.com/effect.jpg'],
      productImageUrls: [],
      garmentImageUrls: ['https://example.com/coat.jpg'],
    })
    expect(parsed.productImageUrls).toEqual([])
    expect(parsed.garmentImageUrls).toEqual(['https://example.com/coat.jpg'])
  })

  it('rejects an effect with no reference slot', () => {
    expect(() =>
      parseEffectgenJobInput({
        effectImageUrls: ['https://example.com/effect.jpg'],
        productImageUrls: [],
      }),
    ).toThrow(/商品图、模特图、服装图或场景图/)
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

describe('listEffectgenDetailSlots', () => {
  it('puts 效果图 first then 商品', () => {
    const slots = listEffectgenDetailSlots(
      parseEffectgenJobInput({
        effectImageUrls: ['https://example.com/effect.jpg'],
        productImageUrls: ['https://example.com/product.jpg'],
        effectImageObjectKeys: ['org_x/effect.webp'],
        productImageObjectKeys: ['org_x/product.webp'],
      }),
    )
    expect(slots.map((s) => s.label)).toEqual(['效果图', '商品'])
    expect(slots[0]?.objectKeys).toEqual(['org_x/effect.webp'])
    expect(slots[1]?.objectKeys).toEqual(['org_x/product.webp'])
  })

  it('includes smart slots in upstream order', () => {
    const slots = listEffectgenDetailSlots(
      parseEffectgenJobInput({
        effectImageUrls: ['https://example.com/effect.jpg'],
        productImageUrls: ['https://example.com/product.jpg'],
        modelImageUrls: ['https://example.com/model.jpg'],
        garmentImageUrls: ['https://example.com/garment.jpg'],
        backgroundImageUrls: ['https://example.com/bg.jpg'],
        swapMode: 'smart',
      }),
    )
    expect(slots.map((s) => s.role)).toEqual([
      'effect',
      'product',
      'model',
      'garment',
      'background',
    ])
  })

  it('omits empty slots', () => {
    const slots = listEffectgenDetailSlots(
      parseEffectgenJobInput({
        effectImageUrls: ['https://example.com/effect.jpg'],
        productImageUrls: ['https://example.com/product.jpg'],
        modelImageUrls: [],
      }),
    )
    expect(slots.some((s) => s.role === 'model')).toBe(false)
  })
})
