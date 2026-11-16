import { describe, expect, it } from 'vitest'
import {
  assertCreativeVideogenImageBudget,
  collectCreativeVideogenRefImageUrls,
  creativeVideogenRefMax,
  parseCreativeVideogenJobInput,
} from './videogen-creative.js'

describe('creativeVideogenRefMax', () => {
  it('uses maxReferenceImages when present', () => {
    expect(creativeVideogenRefMax({ maxReferenceImages: 5 })).toBe(5)
  })

  it('defaults to 1 when unknown', () => {
    expect(creativeVideogenRefMax({})).toBe(1)
  })
})

describe('assertCreativeVideogenImageBudget', () => {
  it('allows empty and at-cap', () => {
    expect(() => assertCreativeVideogenImageBudget([], 1)).not.toThrow()
    expect(() =>
      assertCreativeVideogenImageBudget(['https://a', 'https://b'], 2),
    ).not.toThrow()
  })

  it('rejects over-cap', () => {
    expect(() =>
      assertCreativeVideogenImageBudget(
        ['https://a', 'https://b', 'https://c'],
        2,
      ),
    ).toThrow(/参考图合计 3 张，超过当前视频模型上限 2 张/)
  })
})

describe('parseCreativeVideogenJobInput', () => {
  it('parses prompt, modelId, params, and refImageUrls', () => {
    const parsed = parseCreativeVideogenJobInput({
      prompt: '  shoe walk  ',
      modelId: 'mdl_v1',
      aspect: '16:9',
      resolution: '720p',
      duration: 5,
      generateAudio: true,
      refImageUrls: [' https://a.jpg ', '', 'https://b.jpg'],
    })
    expect(parsed).toEqual({
      prompt: 'shoe walk',
      modelId: 'mdl_v1',
      aspect: '16:9',
      resolution: '720p',
      duration: 5,
      generateAudio: true,
      refImageUrls: ['https://a.jpg', 'https://b.jpg'],
    })
  })

  it('accepts duration -1 and aspectRatio alias', () => {
    const parsed = parseCreativeVideogenJobInput({
      prompt: 'x',
      modelId: 'm',
      aspectRatio: '9:16',
      duration: -1,
    })
    expect(parsed.aspect).toBe('9:16')
    expect(parsed.duration).toBe(-1)
  })

  it('rejects missing prompt or modelId', () => {
    expect(() =>
      parseCreativeVideogenJobInput({ prompt: '', modelId: 'm' }),
    ).toThrow(/描述/)
    expect(() =>
      parseCreativeVideogenJobInput({ prompt: 'x', modelId: '' }),
    ).toThrow(/模型/)
  })
})

describe('collectCreativeVideogenRefImageUrls', () => {
  it('prefers refImageUrls then imageUrls / image_urls', () => {
    expect(
      collectCreativeVideogenRefImageUrls({
        refImageUrls: ['https://a'],
        imageUrls: ['https://b'],
      }),
    ).toEqual(['https://a'])
    expect(
      collectCreativeVideogenRefImageUrls({ image_urls: ['https://c'] }),
    ).toEqual(['https://c'])
  })
})
