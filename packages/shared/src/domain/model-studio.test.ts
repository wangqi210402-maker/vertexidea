import { describe, expect, it } from 'vitest'
import {
  MODEL_STUDIO_DEFAULT_COUNT,
  MODEL_STUDIO_IMAGE_MODEL_KEY,
  modelStudioBillableCount,
  modelStudioImageRequest,
  modelStudioLibraryName,
  parseModelStudioJobInput,
  parseModelStudioZhText,
} from './model-studio.js'

describe('parseModelStudioZhText', () => {
  it('parses a full Chinese brief', () => {
    const parsed = parseModelStudioZhText(
      '40岁以上的中年女模特 长发 短裙 中国面孔',
    )
    expect(parsed.region).toBe('chinese')
    expect(parsed.age).toBe('40s')
    expect(parsed.hairStyle).toBe('long')
    expect(parsed.dressLength).toBe('mini')
  })

  it('parses western age and body', () => {
    const parsed = parseModelStudioZhText('欧美 25岁 短发 米色连衣裙 高挑')
    expect(parsed.region).toBe('western')
    expect(parsed.age).toBe('early twenties')
    expect(parsed.hairStyle).toBe('short')
    expect(parsed.body).toBe('tall')
    expect(parsed.color).toBe('ivory')
  })

  it('leaves empty dims null for blank text', () => {
    const parsed = parseModelStudioZhText('')
    expect(parsed.region).toBeUndefined()
    expect(parsed.age).toBeUndefined()
  })
})

describe('parseModelStudioJobInput', () => {
  it('defaults count and resolution', () => {
    const parsed = parseModelStudioJobInput({ feature: 'model-studio' })
    expect(parsed.count).toBe(MODEL_STUDIO_DEFAULT_COUNT)
    expect(parsed.resolution).toBe('2K')
    expect(parsed.feature).toBe('model-studio')
  })

  it('keeps raw prompt and only explicit UI params (no zh merge)', () => {
    const parsed = parseModelStudioJobInput({
      feature: 'model-studio',
      userPrompt: '中国 长发',
      region: 'western',
      age: '30s',
      count: 3,
    })
    expect(parsed.userPrompt).toBe('中国 长发')
    expect(parsed.region).toBe('western')
    expect(parsed.age).toBe('30s')
    // hairStyle was only in Chinese text — DeepSeek owns that, not local parse
    expect(parsed.hairStyle).toBeUndefined()
    expect(parsed.count).toBe(3)
  })

  it('allows empty prompt with structured params', () => {
    const parsed = parseModelStudioJobInput({
      feature: 'model-studio',
      region: 'chinese',
      age: '40s',
      hairStyle: 'long',
      body: 'slim',
      count: 2,
    })
    expect(parsed.userPrompt).toBeUndefined()
    expect(parsed.region).toBe('chinese')
    expect(parsed.age).toBe('40s')
    expect(parsed.hairStyle).toBe('long')
    expect(parsed.body).toBe('slim')
  })

  it('soft-defaults count from Chinese text when count omitted', () => {
    const parsed = parseModelStudioJobInput({
      feature: 'model-studio',
      userPrompt: '生成 4 张',
    })
    expect(parsed.count).toBe(4)
    expect(parsed.userPrompt).toBe('生成 4 张')
  })

  it('rejects wrong feature', () => {
    expect(() =>
      parseModelStudioJobInput({ feature: 'model-white' }),
    ).toThrow(/model-studio/)
  })
})

describe('modelStudioLibraryName', () => {
  it('names each still when the user leaves the name empty', () => {
    expect(modelStudioLibraryName(undefined, '林晚', 0, 2)).toBe('林晚')
    expect(modelStudioLibraryName('  ', '苏澄', 1, 2)).toBe('苏澄')
  })

  it('uses the typed name for a single still and a prefix for a batch', () => {
    expect(modelStudioLibraryName('春季', '林晚', 0, 1)).toBe('春季')
    expect(modelStudioLibraryName('春季', '林晚', 0, 2)).toBe('春季 · 林晚')
  })
})

describe('modelStudioImageRequest', () => {
  it('calls GPT-Image-2.6 Ext Sunburst and bills the existing 2.6 tier', () => {
    const body = modelStudioImageRequest('a fashion model', '2K')
    expect(MODEL_STUDIO_IMAGE_MODEL_KEY).toBe('gpt-image-2.6-sunburst')
    expect(body.model).toBe('gpt-image-2.6-ext')
    expect(body.version).toBe('sunburst')
    expect(body.resolution).toBe('2k')
    expect(body.size).toBe('2:3')
    expect(body.n).toBe(1)
    expect(body.quality).toBe('high')
    expect(modelStudioImageRequest('a fashion model', '1K').resolution).toBe(
      '1k',
    )
    expect(modelStudioImageRequest('a fashion model', '4K').resolution).toBe(
      '4k',
    )
  })
})

describe('modelStudioBillableCount', () => {
  it('reads count from input', () => {
    expect(modelStudioBillableCount({ count: 4 })).toBe(4)
    expect(modelStudioBillableCount({})).toBe(MODEL_STUDIO_DEFAULT_COUNT)
  })
})
