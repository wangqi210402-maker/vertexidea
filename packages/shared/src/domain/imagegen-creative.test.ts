import { describe, expect, it } from 'vitest'
import { CAPS_SEEDREAM_55_APIMART } from './image-capability-presets.js'
import {
  CREATIVE_OUTPUT_COUNT_MAX,
  assertCreativeInputImageBudget,
  clampCreativeOutputCount,
  collectCreativeRefImageUrls,
  creativeBillableCount,
  creativeOutputMax,
  creativeRefMax,
  parseCreativeImagegenJobInput,
} from './imagegen-creative.js'

describe('clampCreativeOutputCount / creativeBillableCount', () => {
  it('clamps to 1–CREATIVE_OUTPUT_COUNT_MAX', () => {
    expect(clampCreativeOutputCount(undefined)).toBe(1)
    expect(clampCreativeOutputCount(3)).toBe(3)
    expect(clampCreativeOutputCount(9)).toBe(CREATIVE_OUTPUT_COUNT_MAX)
    expect(creativeBillableCount({ count: 4 })).toBe(4)
    expect(clampCreativeOutputCount(4, 1)).toBe(1)
  })
})

describe('creativeOutputMax', () => {
  it('keeps Seedream 5.5 at one still', () => {
    expect(creativeOutputMax(CAPS_SEEDREAM_55_APIMART)).toBe(1)
  })

  it('uses the creative ceiling when the model does not cap outputs', () => {
    expect(creativeOutputMax({})).toBe(CREATIVE_OUTPUT_COUNT_MAX)
  })
})

describe('creativeRefMax', () => {
  it('uses maxInputImages when present', () => {
    expect(creativeRefMax({ maxInputImages: 14 })).toBe(14)
  })

  it('defaults to 1 when unknown', () => {
    expect(creativeRefMax({})).toBe(1)
  })
})

describe('assertCreativeInputImageBudget', () => {
  it('allows empty and at-cap', () => {
    expect(() => assertCreativeInputImageBudget([], 1)).not.toThrow()
    expect(() =>
      assertCreativeInputImageBudget(['https://a', 'https://b'], 2),
    ).not.toThrow()
  })

  it('rejects over-cap', () => {
    expect(() =>
      assertCreativeInputImageBudget(
        ['https://a', 'https://b', 'https://c'],
        2,
      ),
    ).toThrow(/参考图合计 3 张，超过当前生图模型上限 2 张/)
  })
})

describe('parseCreativeImagegenJobInput', () => {
  it('parses prompt, modelId, and refImageUrls', () => {
    const parsed = parseCreativeImagegenJobInput({
      prompt: '  red shoes  ',
      modelId: 'mdl_1',
      aspect: '1:1',
      resolution: '1K',
      refImageUrls: [' https://a.jpg ', '', 'https://b.jpg'],
      refAssetId: 'legacy-ignored',
    })
    expect(parsed).toEqual({
      prompt: 'red shoes',
      modelId: 'mdl_1',
      aspect: '1:1',
      resolution: '1K',
      size: undefined,
      seed: undefined,
      count: undefined,
      refImageUrls: ['https://a.jpg', 'https://b.jpg'],
    })
  })

  it('rejects missing prompt or modelId', () => {
    expect(() =>
      parseCreativeImagegenJobInput({ prompt: '', modelId: 'm' }),
    ).toThrow(/描述/)
    expect(() =>
      parseCreativeImagegenJobInput({ prompt: 'x', modelId: '' }),
    ).toThrow(/模型/)
  })
})

describe('collectCreativeRefImageUrls', () => {
  it('prefers refImageUrls then imageUrls / image_urls', () => {
    expect(
      collectCreativeRefImageUrls({
        refImageUrls: ['https://a'],
        imageUrls: ['https://b'],
      }),
    ).toEqual(['https://a'])
    expect(
      collectCreativeRefImageUrls({ image_urls: ['https://c'] }),
    ).toEqual(['https://c'])
  })
})
