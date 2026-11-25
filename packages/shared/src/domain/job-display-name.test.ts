import { describe, expect, it } from 'vitest'
import { parseEffectgenJobInput } from './effectgen.js'
import { parseCreativeImagegenJobInput } from './imagegen-creative.js'
import {
  collectSourceLabels,
  jobCardTitle,
  jobDisplayName,
  mergeSourceLabels,
  parseSourceLabels,
} from './job-display-name.js'
import { parseModelWhiteJobInput } from './model-white.js'
import { parseVideogenJobInput } from './videogen.js'
import { parseWhiteBgJobInput } from './white-bg.js'

describe('jobDisplayName', () => {
  it('uses the Chinese feature the user picked', () => {
    expect(jobDisplayName('effectgen', 'effect')).toBe('商品替换')
    expect(jobDisplayName('imagegen', 'one-to-one-replace')).toBe('商品替换')
    expect(jobDisplayName('effectgen', 'model-white')).toBe('白底模特')
    expect(jobDisplayName('effectgen', 'buyer-show')).toBe('种草素材')
    expect(jobDisplayName('imagegen', 'buyer-show')).toBe('种草素材')
    expect(jobDisplayName('effectgen', 'model-studio')).toBe('虚拟模特')
    expect(jobDisplayName('imagegen', 'bg-replace')).toBe('白底模特')
    expect(jobDisplayName('effectgen', 'white-bg')).toBe('白底图')
    expect(jobDisplayName('imagegen', 'white-bg')).toBe('白底图')
    expect(jobDisplayName('imagegen', 'creative')).toBe('创意生图')
    expect(jobDisplayName('imagegen', 'product-set')).toBe('商品套图')
    expect(jobDisplayName('videogen', 'generate')).toBe('视频生成')
    expect(jobDisplayName('videogen', 'creative')).toBe('创意成片')
    expect(jobDisplayName('replicate', 'generate')).toBe('复刻生成')
    expect(jobDisplayName('effectgen', 'boots')).toBe('靴筒效果')
  })

  it('does not leak module/feature slugs', () => {
    expect(jobDisplayName('effectgen', 'unknown')).toBe('生成任务')
  })
})

describe('jobCardTitle', () => {
  it('prefers brand and sku over the feature name', () => {
    expect(
      jobCardTitle({
        module: 'effectgen',
        feature: 'effect',
        input: {
          sourceLabels: [
            { brand: '百丽', sku: 'HB-7538' },
            { brand: ' 百丽 ', sku: ' HB-7538 ' },
            { brand: '', sku: 'ND-2201' },
          ],
        },
      }),
    ).toBe('百丽 HB-7538、ND-2201')
  })

  it('reads a single sku field when sourceLabels is absent', () => {
    expect(
      jobCardTitle({
        module: 'replicate',
        feature: 'generate',
        input: { brand: '百丽', sku: 'HB-1' },
      }),
    ).toBe('百丽 HB-1')
  })

  it('falls back to the feature name when nothing has a sku', () => {
    expect(
      jobCardTitle({
        module: 'effectgen',
        feature: 'white-bg',
        input: { sourceLabels: [{ brand: '百丽', sku: '  ' }] },
      }),
    ).toBe('白底图')
    expect(
      jobCardTitle({ module: 'effectgen', feature: 'effect' }),
    ).toBe('商品替换')
  })
})

describe('source label helpers', () => {
  it('collects only refs that have a sku', () => {
    expect(
      collectSourceLabels([
        { brand: '百丽', sku: null },
        { brand: '百丽', sku: 'HB-1' },
      ]),
    ).toEqual([{ brand: '百丽', sku: 'HB-1' }])
    expect(parseSourceLabels('nope')).toBeUndefined()
  })

  it('survives job input parsers', () => {
    const sourceLabels = [{ brand: '百丽', sku: 'HB-1' }]
    expect(
      parseEffectgenJobInput({
        effectImageUrls: ['https://example.com/effect.jpg'],
        productImageUrls: ['https://example.com/shoe.jpg'],
        sourceLabels,
      }).sourceLabels,
    ).toEqual(sourceLabels)
    expect(
      parseWhiteBgJobInput({
        imageUrls: ['https://example.com/shoe.jpg'],
        angles: ['front'],
        sourceLabels,
      }).sourceLabels,
    ).toEqual(sourceLabels)
    expect(
      parseModelWhiteJobInput({
        productImageUrls: ['https://example.com/shoe.jpg'],
        identityImageUrl: 'https://example.com/face.jpg',
        fullbodyImageUrl: 'https://example.com/body.jpg',
        sourceLabels,
      }).sourceLabels,
    ).toEqual(sourceLabels)
    expect(
      parseCreativeImagegenJobInput({
        prompt: '白色短靴',
        modelId: 'mdl_image',
        sourceLabels,
      }).sourceLabels,
    ).toEqual(sourceLabels)
    expect(
      parseVideogenJobInput({
        mode: 'shoe',
        modelId: 'mdl_wan',
        shoeImageUrls: ['https://example.com/shoe.jpg'],
        videoUrl: 'https://example.com/ref.mp4',
        sourceLabels,
      }).sourceLabels,
    ).toEqual(sourceLabels)
  })

  it('merges labels across batch units', () => {
    expect(
      mergeSourceLabels([
        { sourceLabels: [{ brand: '百丽', sku: 'HB-1' }] },
        { sourceLabels: [{ brand: '百丽', sku: 'HB-2' }] },
        { note: 'skip' },
      ]),
    ).toEqual([
      { brand: '百丽', sku: 'HB-1' },
      { brand: '百丽', sku: 'HB-2' },
    ])
  })
})
