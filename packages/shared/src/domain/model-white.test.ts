import { describe, expect, it } from 'vitest'
import {
  modelWhiteBillablePoseCount,
  modelWhiteThumbViews,
  parseModelWhiteJobInput,
} from './model-white.js'

const base = {
  feature: 'model-white',
  productImageUrls: ['https://cdn.example/shoe.jpg'],
  identityImageUrl: 'https://cdn.example/face.jpg',
  fullbodyImageUrl: 'https://cdn.example/body.jpg',
}

describe('parseModelWhiteJobInput', () => {
  it('requires product, identity, and fullbody', () => {
    expect(parseModelWhiteJobInput(base)).toMatchObject({
      resolution: '2K',
      garmentImageUrl: undefined,
    })
    expect(() =>
      parseModelWhiteJobInput({ ...base, identityImageUrl: '  ' }),
    ).toThrow(/身份图/)
    expect(() =>
      parseModelWhiteJobInput({ ...base, productImageUrls: [] }),
    ).toThrow(/商品图/)
  })

  it('keeps an optional garment and hem note', () => {
    const parsed = parseModelWhiteJobInput({
      ...base,
      garmentImageUrl: 'https://cdn.example/dress.jpg',
      hemNote: '及膝',
      resolution: '2k',
    })
    expect(parsed.garmentImageUrl).toBe('https://cdn.example/dress.jpg')
    expect(parsed.hemNote).toBe('及膝')
    expect(parsed.resolution).toBe('2K')
    expect(parseModelWhiteJobInput({ ...base, resolution: '1k' }).resolution).toBe(
      '1K',
    )
    expect(parseModelWhiteJobInput({ ...base, resolution: '4K' }).resolution).toBe(
      '4K',
    )
    expect(() =>
      parseModelWhiteJobInput({ ...base, resolution: '8K' }),
    ).toThrow(/1K/)
  })

  it('bills two stills per round, defaulting to one round', () => {
    expect(modelWhiteBillablePoseCount()).toBe(2)
    expect(modelWhiteBillablePoseCount({ rounds: 4 })).toBe(8)
    expect(parseModelWhiteJobInput({ ...base, rounds: 3 }).rounds).toBe(3)
    expect(() => parseModelWhiteJobInput({ ...base, rounds: 5 })).toThrow(/1–4/)
  })
})

describe('modelWhiteThumbViews', () => {
  it('marks a stored pose ready and the other as recognition', () => {
    const views = modelWhiteThumbViews({
      status: 'running',
      progress: 5,
      poses: ['P1-1', 'P2-1'],
      outputs: [{ id: 'out_1', url: 'https://cdn.example/a.jpg', meta: { pose: 'P1-1' } }],
    })
    expect(views[0]).toMatchObject({ pose: 'P1-1', view: 'ready', outputId: 'out_1' })
    expect(views[1]).toMatchObject({ pose: 'P2-1', view: 'recognize', outputId: null })
  })
})
