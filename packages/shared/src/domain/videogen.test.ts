import { describe, expect, it } from 'vitest'
import {
  parseVideogenJobInput,
  resolveVideogenReferenceDurationSec,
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

    expect(() =>
      parseVideogenJobInput({
        mode: 'shoe_face',
        modelId: 'mdl_wan',
        shoeImageUrls: ['https://cdn.example/shoe.png'],
        faceImageUrls: ['https://cdn.example/face.png'],
        videoUrl: 'https://cdn.example/ref.mp4',
      }),
    ).toThrow(/模特库/)

    const withFace = parseVideogenJobInput({
      mode: 'shoe_face',
      modelId: 'mdl_wan',
      shoeImageUrls: ['https://cdn.example/shoe.png'],
      faceImageUrls: ['https://cdn.example/face.png'],
      faceLibrarySlots: [{ modelId: 'lbm_1', slotId: 'lbs_1' }],
      videoUrl: 'https://cdn.example/ref.mp4',
    })
    expect(withFace.faceLibrarySlots).toHaveLength(1)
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

  it('uses referenceDurationMs as the only client duration and ignores a picker', () => {
    const parsed = parseVideogenJobInput({
      mode: 'shoe',
      modelId: 'mdl_wan',
      shoeImageUrls: ['https://cdn.example/shoe.png'],
      videoUrl: 'https://cdn.example/ref.mp4',
      referenceDurationMs: 12_400,
      duration: 5,
    })
    expect(parsed.referenceDurationMs).toBe(12_400)
    expect(parsed.duration).toBe(12)
  })

  it('rounds a short measurement up to at least one second', () => {
    const parsed = parseVideogenJobInput({
      mode: 'shoe',
      modelId: 'mdl_wan',
      shoeImageUrls: ['https://cdn.example/shoe.png'],
      videoUrl: 'https://cdn.example/ref.mp4',
      referenceDurationMs: 400,
    })
    expect(parsed.duration).toBe(1)
  })

  it('rejects a non-positive measurement and keeps a legacy seconds value', () => {
    const parsed = parseVideogenJobInput({
      mode: 'shoe',
      modelId: 'mdl_wan',
      shoeImageUrls: ['https://cdn.example/shoe.png'],
      videoUrl: 'https://cdn.example/ref.mp4',
      referenceDurationMs: Number.NaN,
      duration: 7.6,
    })
    expect(parsed.referenceDurationMs).toBeUndefined()
    expect(parsed.duration).toBe(8)
  })

  it('drops a zero or negative duration', () => {
    const parsed = parseVideogenJobInput({
      mode: 'shoe',
      modelId: 'mdl_wan',
      shoeImageUrls: ['https://cdn.example/shoe.png'],
      videoUrl: 'https://cdn.example/ref.mp4',
      duration: 0,
    })
    expect(parsed.duration).toBeUndefined()
    expect(parsed.referenceDurationMs).toBeUndefined()
  })

  it('accepts smart mode with only a scene and a reference video', () => {
    const parsed = parseVideogenJobInput({
      mode: 'smart',
      modelId: 'mdl_wan',
      shoeImageUrls: [],
      backgroundImageUrls: ['https://cdn.example/scene.png'],
      videoUrl: 'https://cdn.example/ref.mp4',
    })
    expect(parsed.mode).toBe('smart')
    expect(parsed.shoeImageUrls).toEqual([])
    expect(parsed.backgroundImageUrls).toEqual(['https://cdn.example/scene.png'])
    expect(parsed.apparelImageUrls).toBeUndefined()
    expect(parsed.faceImageUrls).toBeUndefined()
  })

  it('rejects smart mode when every replace slot is empty', () => {
    expect(() =>
      parseVideogenJobInput({
        mode: 'smart',
        modelId: 'mdl_wan',
        videoUrl: 'https://cdn.example/ref.mp4',
      }),
    ).toThrow(/至少上传鞋子、模特、服装、场景/)
  })

  it('still rejects shoe mode without a shoe image', () => {
    expect(() =>
      parseVideogenJobInput({
        mode: 'shoe',
        modelId: 'mdl_wan',
        videoUrl: 'https://cdn.example/ref.mp4',
      }),
    ).toThrow(/鞋子图/)
  })
})

describe('resolveVideogenReferenceDurationSec', () => {
  it('rounds to the nearest second and does not snap to a preset', () => {
    expect(resolveVideogenReferenceDurationSec(7)).toBe(7)
    expect(resolveVideogenReferenceDurationSec(12.4)).toBe(12)
    expect(resolveVideogenReferenceDurationSec(12.6, 30)).toBe(13)
    expect(resolveVideogenReferenceDurationSec(0.2)).toBe(1)
  })

  it('clamps only to the model maximum', () => {
    expect(resolveVideogenReferenceDurationSec(45, 30)).toBe(30)
    expect(resolveVideogenReferenceDurationSec(3, 30)).toBe(3)
  })

  it('rejects a non-positive measurement', () => {
    expect(() => resolveVideogenReferenceDurationSec(0)).toThrow(/时长/)
    expect(() => resolveVideogenReferenceDurationSec(Number.NaN)).toThrow(/时长/)
  })
})
