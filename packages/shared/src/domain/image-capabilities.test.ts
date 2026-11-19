import { describe, expect, it } from 'vitest'
import {
  defaultImageAspectRatio,
  defaultImageResolution,
  parseImageCapabilities,
  resolveImageWireParams,
} from './image-capabilities.js'
import {
  CAPS_GPT_IMAGE_25,
  CAPS_GPT_IMAGE_26,
  CAPS_NANO_BANANA_21,
  CAPS_SEEDREAM_55_APIMART,
  CAPS_SEEDREAM_ARK_PRO,
} from './image-capability-presets.js'

describe('parseImageCapabilities', () => {
  it('returns empty for missing bag', () => {
    expect(parseImageCapabilities(undefined)).toEqual({})
    expect(parseImageCapabilities(null)).toEqual({})
  })

  it('parses lists and wire mode', () => {
    const caps = parseImageCapabilities({
      sizeWire: 'aspect_and_resolution',
      aspectRatios: ['1:1', '16:9', ''],
      resolutions: ['1K', '2K'],
      defaultAspectRatio: '1:1',
      defaultResolution: '2K',
      seed: true,
      maxInputImages: 14,
    })
    expect(caps.aspectRatios).toEqual(['1:1', '16:9'])
    expect(caps.resolutions).toEqual(['1K', '2K'])
    expect(caps.defaultAspectRatio).toBe('1:1')
    expect(caps.defaultResolution).toBe('2K')
    expect(caps.seed).toBe(true)
    expect(caps.sizeWire).toBe('aspect_and_resolution')
    expect(caps.maxInputImages).toBe(14)
    expect(caps.maxOutputImages).toBeUndefined()
  })
})

describe('image capability presets', () => {
  it('documents Banana / GPT input image caps', () => {
    expect(CAPS_NANO_BANANA_21.maxInputImages).toBe(14)
    expect(CAPS_GPT_IMAGE_25.maxInputImages).toBe(16)
    expect(CAPS_GPT_IMAGE_26.maxInputImages).toBe(16)
    expect(CAPS_GPT_IMAGE_26.resolutions).toEqual(['1k', '2k', '4k'])
    expect(CAPS_GPT_IMAGE_26.seed).toBeUndefined()
    expect(CAPS_SEEDREAM_55_APIMART.maxInputImages).toBe(10)
    expect(CAPS_SEEDREAM_55_APIMART.maxOutputImages).toBe(1)
    expect(CAPS_SEEDREAM_55_APIMART.defaultResolution).toBe('2K')
    expect(CAPS_SEEDREAM_55_APIMART.seed).toBeUndefined()
    expect(CAPS_SEEDREAM_55_APIMART.aspectRatios).not.toContain('auto')
    expect(
      parseImageCapabilities(CAPS_SEEDREAM_55_APIMART).maxOutputImages,
    ).toBe(1)
  })
})

describe('resolveImageWireParams', () => {
  it('maps APIMart aspect_and_resolution: size carries aspect', () => {
    const wire = resolveImageWireParams(CAPS_GPT_IMAGE_25, {
      aspectRatio: '16:9',
      resolution: '2k',
    })
    expect(wire).toEqual({
      size: '16:9',
      aspectRatio: '16:9',
      resolution: '2k',
    })
  })

  it('maps Seedream 5.5 aspect plus resolution, defaulting to 2K', () => {
    const wire = resolveImageWireParams(CAPS_SEEDREAM_55_APIMART, {
      aspectRatio: '16:9',
      resolution: '1.5K',
    })
    expect(wire).toEqual({
      size: '16:9',
      aspectRatio: '16:9',
      resolution: '1.5K',
    })
    expect(defaultImageResolution(CAPS_SEEDREAM_55_APIMART)).toBe('2K')
  })

  it('maps Ark resolution_as_size to pixel when aspect known', () => {
    const wire = resolveImageWireParams(CAPS_SEEDREAM_ARK_PRO, {
      aspectRatio: '16:9',
      resolution: '2K',
    })
    expect(wire.size).toBe('2816x1584')
    expect(wire.resolution).toBe('2K')
    expect(wire.aspectRatio).toBe('16:9')
  })

  it('falls back to defaults for unknown UI values', () => {
    expect(defaultImageAspectRatio(CAPS_GPT_IMAGE_25)).toBe('1:1')
    expect(defaultImageResolution(CAPS_GPT_IMAGE_25)).toBe('1k')
    const wire = resolveImageWireParams(CAPS_GPT_IMAGE_25, {
      aspectRatio: 'nope',
      resolution: 'nope',
    })
    expect(wire.size).toBe('1:1')
    expect(wire.resolution).toBe('1k')
  })
})
