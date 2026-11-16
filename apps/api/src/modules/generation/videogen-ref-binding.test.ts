import { describe, expect, it } from 'vitest'
import { buildVideogenRefBinding } from './videogen-ref-binding.js'

describe('buildVideogenRefBinding', () => {
  it('numbers shoe then apparel then face continuously', () => {
    const binding = buildVideogenRefBinding({
      mode: 'shoe_apparel_face',
      shoeUrls: ['s1', 's2', 's3'],
      apparelUrls: ['a1', 'a2'],
      faceUrls: ['f1'],
      videoUrls: ['v1'],
    })
    expect(binding.images.map((i) => i.token)).toEqual([
      '@图片1',
      '@图片2',
      '@图片3',
      '@图片4',
      '@图片5',
      '@图片6',
    ])
    expect(binding.images.map((i) => i.role)).toEqual([
      'shoe',
      'shoe',
      'shoe',
      'apparel',
      'apparel',
      'face',
    ])
    expect(binding.videos[0]?.token).toBe('@视频1')
    expect(binding.slotLegend).toContain('@图片1–3')
    expect(binding.slotLegend).toContain('@图片4–5')
    expect(binding.slotLegend).toContain('@图片6')
    expect(binding.slotLegend).toContain('@视频1')
  })

  it('shoe-only skips apparel/face groups', () => {
    const binding = buildVideogenRefBinding({
      mode: 'shoe',
      shoeUrls: ['s1'],
      apparelUrls: ['ignored'],
      faceUrls: ['ignored'],
      videoUrls: ['v1'],
    })
    expect(binding.images).toHaveLength(1)
    expect(binding.images[0]?.role).toBe('shoe')
    expect(binding.slotLegend).not.toContain('衣服')
    expect(binding.slotLegend).not.toContain('人脸')
  })

  it('smart scene-only omits shoe, apparel, and model tokens', () => {
    const binding = buildVideogenRefBinding({
      mode: 'smart',
      shoeUrls: [],
      backgroundUrls: ['bg1'],
      videoUrls: ['v1'],
    })
    expect(binding.images.map((i) => i.role)).toEqual(['background'])
    expect(binding.images[0]?.token).toBe('@图片1')
    expect(binding.slotLegend).toContain('场景参考')
    expect(binding.slotLegend).not.toContain('鞋子')
    expect(binding.slotLegend).not.toContain('衣服')
    expect(binding.slotLegend).not.toContain('模特')
    expect(binding.videos[0]?.token).toBe('@视频1')
  })

  it('smart shoe-only legend names the shoe and the reference video', () => {
    const binding = buildVideogenRefBinding({
      mode: 'smart',
      shoeUrls: ['s1'],
      apparelUrls: [],
      faceUrls: [],
      backgroundUrls: [],
      videoUrls: ['v1'],
    })
    expect(binding.images.map((i) => i.role)).toEqual(['shoe'])
    expect(binding.slotLegend).toContain('@图片1')
    expect(binding.slotLegend).toContain('@视频1')
    expect(binding.slotLegend).not.toContain('衣服')
    expect(binding.slotLegend).not.toContain('模特')
    expect(binding.slotLegend).not.toContain('场景参考')
  })
})
