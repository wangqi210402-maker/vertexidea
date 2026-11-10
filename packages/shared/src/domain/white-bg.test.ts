import { describe, expect, it } from 'vitest'
import { EFFECT_STILL_MAX_INPUT_IMAGES } from './effectgen.js'
import {
  parseWhiteBgJobInput,
  whiteBgBillableAngleCount,
  whiteBgThumbViews,
} from './white-bg.js'

const url = 'https://cdn.example.com/shoe.jpg'

describe('parseWhiteBgJobInput', () => {
  it('defaults to 2K and canonical angle order', () => {
    const parsed = parseWhiteBgJobInput({
      imageUrls: [` ${url} `],
      angles: ['sole', 'side45', 'front'],
      userPrompt: '  黑色  ',
    })
    expect(parsed.resolution).toBe('2K')
    expect(parsed.angles).toEqual(['side45', 'front', 'sole'])
    expect(parsed.userPrompt).toBe('黑色')
    expect(parsed.imageUrls).toEqual([url])
  })

  it('rejects an empty set, unknown angles, and too many images', () => {
    expect(() =>
      parseWhiteBgJobInput({ imageUrls: [url], angles: [] }),
    ).toThrow(/至少选择一个角度/)
    expect(() =>
      parseWhiteBgJobInput({ imageUrls: [url], angles: ['profile'] }),
    ).toThrow(/角度无效/)
    expect(() =>
      parseWhiteBgJobInput({ imageUrls: [], angles: ['front'] }),
    ).toThrow(/至少上传一张/)
    expect(() =>
      parseWhiteBgJobInput({
        imageUrls: Array.from(
          { length: EFFECT_STILL_MAX_INPUT_IMAGES + 1 },
          (_, i) => `https://cdn.example.com/${i}.jpg`,
        ),
        angles: ['front'],
      }),
    ).toThrow(/上限/)
  })

  it('accepts 4K and rejects 1K', () => {
    expect(
      parseWhiteBgJobInput({
        imageUrls: [url],
        angles: ['top'],
        resolution: '4k',
      }).resolution,
    ).toBe('4K')
    expect(() =>
      parseWhiteBgJobInput({
        imageUrls: [url],
        angles: ['top'],
        resolution: '1K',
      }),
    ).toThrow(/2K \/ 4K/)
  })
})

describe('whiteBgThumbViews', () => {
  const angles = ['side45', 'front'] as const

  it('shows every slot as recognition before generation starts', () => {
    expect(
      whiteBgThumbViews({
        status: 'running',
        progress: 5,
        angles,
        outputs: [],
      }).map((slot) => slot.view),
    ).toEqual(['recognize', 'recognize'])
  })

  it('maps a finished angle by meta and leaves the rest generating', () => {
    const views = whiteBgThumbViews({
      status: 'running',
      progress: 10,
      angles,
      outputs: [
        {
          id: 'out_front',
          url: 'https://cdn.example.com/front.jpg',
          meta: { angle: 'front' },
        },
      ],
    })
    expect(views).toEqual([
      { angle: 'side45', view: 'generate', outputId: null },
      { angle: 'front', view: 'ready', outputId: 'out_front' },
    ])
  })

  it('does not treat stored images as success after the job fails', () => {
    expect(
      whiteBgThumbViews({
        status: 'failed',
        progress: 40,
        angles,
        outputs: [
          {
            id: 'out_front',
            url: 'https://cdn.example.com/front.jpg',
            meta: { angle: 'front' },
          },
        ],
      }).map((slot) => slot.view),
    ).toEqual(['failed', 'failed'])
  })
})

describe('whiteBgBillableAngleCount', () => {
  it('counts unique known angles', () => {
    expect(
      whiteBgBillableAngleCount({ angles: ['sole', 'side45', 'side45'] }),
    ).toBe(2)
    expect(whiteBgBillableAngleCount({})).toBe(1)
  })
})
