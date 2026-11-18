import { describe, expect, it } from 'vitest'
import {
  buyerShowAspectLabel,
  buyerShowBillableCount,
  buyerShowShotIds,
  buyerShowThumbViews,
  buyerShowWireAspect,
  parseBuyerShowJobInput,
} from './buyer-show.js'

const base = {
  feature: 'buyer-show',
  productImageUrls: ['https://cdn.example/shoe.jpg'],
}

describe('parseBuyerShowJobInput', () => {
  it('defaults count, aspect, and resolution', () => {
    expect(parseBuyerShowJobInput(base)).toMatchObject({
      count: 4,
      aspectRatio: 'auto',
      resolution: '2K',
      modelImageUrl: undefined,
      garmentImageUrl: undefined,
      backgroundImageUrl: undefined,
    })
  })

  it('keeps optional refs and a concrete aspect', () => {
    const parsed = parseBuyerShowJobInput({
      ...base,
      modelImageUrl: ' https://cdn.example/model.jpg ',
      garmentImageUrl: '',
      backgroundImageUrl: 'https://cdn.example/room.jpg',
      count: 2,
      aspectRatio: '9:16',
      resolution: '4k',
      userPrompt: '冬天，不要露正脸',
    })
    expect(parsed.modelImageUrl).toBe('https://cdn.example/model.jpg')
    expect(parsed.garmentImageUrl).toBeUndefined()
    expect(parsed.backgroundImageUrl).toBe('https://cdn.example/room.jpg')
    expect(parsed.count).toBe(2)
    expect(parsed.aspectRatio).toBe('9:16')
    expect(parsed.resolution).toBe('4K')
    expect(parsed.userPrompt).toBe('冬天，不要露正脸')
  })

  it('rejects an empty product list, a bad count, and an unknown aspect', () => {
    expect(() =>
      parseBuyerShowJobInput({ ...base, productImageUrls: [] }),
    ).toThrow(/商品图/)
    expect(() => parseBuyerShowJobInput({ ...base, count: 9 })).toThrow(/1–8/)
    expect(() => parseBuyerShowJobInput({ ...base, count: 0 })).toThrow(/1–8/)
    expect(() =>
      parseBuyerShowJobInput({ ...base, aspectRatio: '2:1' }),
    ).toThrow(/画幅/)
    expect(() =>
      parseBuyerShowJobInput({ ...base, resolution: '8K' }),
    ).toThrow(/1K/)
  })
})

describe('buyerShowWireAspect', () => {
  it('turns auto into 3:4 and keeps an explicit ratio', () => {
    expect(buyerShowWireAspect('auto')).toBe('3:4')
    expect(buyerShowWireAspect('')).toBe('3:4')
    expect(buyerShowWireAspect('16:9')).toBe('16:9')
    expect(buyerShowAspectLabel('auto')).toBe('自动')
    expect(buyerShowAspectLabel('3:4')).toBe('3:4')
  })
})

describe('buyerShowBillableCount', () => {
  it('bills one still per image and defaults to four', () => {
    expect(buyerShowBillableCount()).toBe(4)
    expect(buyerShowBillableCount({ count: 1 })).toBe(1)
    expect(buyerShowBillableCount({ count: '6' })).toBe(6)
    expect(buyerShowShotIds(3)).toEqual(['1', '2', '3'])
  })
})

describe('buyerShowThumbViews', () => {
  it('marks a stored shot ready and the other as recognition', () => {
    const views = buyerShowThumbViews({
      status: 'running',
      progress: 5,
      shots: ['1', '2'],
      outputs: [
        {
          id: 'out_1',
          url: 'https://cdn.example/a.jpg',
          meta: { shot: '1' },
        },
      ],
    })
    expect(views[0]).toMatchObject({ shot: '1', view: 'ready', outputId: 'out_1' })
    expect(views[1]).toMatchObject({ shot: '2', view: 'recognize', outputId: null })
  })

  it('switches to generate once prompt writing has finished', () => {
    const views = buyerShowThumbViews({
      status: 'running',
      progress: 10,
      shots: ['1'],
      outputs: [],
    })
    expect(views[0]?.view).toBe('generate')
  })
})
