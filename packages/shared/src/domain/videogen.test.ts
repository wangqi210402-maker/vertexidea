import { describe, expect, it } from 'vitest'
import {
  parseVideogenJobInput,
  videogenNeedsApparel,
  videogenNeedsFace,
} from './videogen.js'

describe('parseVideogenJobInput', () => {
  it('accepts shoe mode with shoe + video only', () => {
    const parsed = parseVideogenJobInput({
      mode: 'shoe',
      modelId: 'mdl_wan',
      shoeImageUrls: ['https://cdn.example/shoe.png'],
      videoUrl: 'https://cdn.example/ref.mp4',
    })
    expect(parsed.mode).toBe('shoe')
    expect(parsed.shoeImageUrls).toHaveLength(1)
    expect(parsed.userPrompt).toBeUndefined()
    expect(videogenNeedsApparel('shoe')).toBe(false)
    expect(videogenNeedsFace('shoe')).toBe(false)
  })

  it('requires apparel/face for richer modes', () => {
    expect(() =>
      parseVideogenJobInput({
        mode: 'shoe_apparel',
        modelId: 'mdl_wan',
        shoeImageUrls: ['https://cdn.example/shoe.png'],
        videoUrl: 'https://cdn.example/ref.mp4',
      }),
    ).toThrow(/衣服/)

    expect(() =>
      parseVideogenJobInput({
        mode: 'shoe_face',
        modelId: 'mdl_wan',
        shoeImageUrls: ['https://cdn.example/shoe.png'],
        videoUrl: 'https://cdn.example/ref.mp4',
      }),
    ).toThrow(/人脸/)
  })

  it('maps prompt alias to optional userPrompt', () => {
    const parsed = parseVideogenJobInput({
      mode: 'shoe',
      modelId: 'mdl_wan',
      shoeImageUrls: ['https://cdn.example/a.png', 'https://cdn.example/b.png'],
      videoUrl: 'https://cdn.example/ref.mp4',
      prompt: '  强调鞋面光泽  ',
    })
    expect(parsed.userPrompt).toBe('强调鞋面光泽')
    expect(parsed.shoeImageUrls).toHaveLength(2)
  })
})
