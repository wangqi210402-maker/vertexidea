import { describe, expect, it } from 'vitest'
import {
  defaultVideoAspectRatio,
  defaultVideoDuration,
  defaultVideoResolution,
  parseVideoCapabilities,
  resolveVideoWireParams,
  videoDurationOptions,
  videoDurationRange,
} from './video-capabilities.js'
import {
  CAPS_SEEDANCE_25_APIMART,
  CAPS_WAN30_VIDEO_APIMART,
} from './video-capability-presets.js'

describe('parseVideoCapabilities', () => {
  it('returns empty for missing bag', () => {
    expect(parseVideoCapabilities(undefined)).toEqual({})
    expect(parseVideoCapabilities(null)).toEqual({})
  })

  it('parses lists, bounds, and audio flags', () => {
    const caps = parseVideoCapabilities({
      sizeWire: 'size_as_aspect',
      aspectRatios: ['16:9', 'adaptive', ''],
      resolutions: ['480p', '720p'],
      durations: [4, 5, 30, -1],
      defaultAspectRatio: 'adaptive',
      defaultResolution: '720p',
      defaultDuration: 5,
      minDuration: 4,
      maxDuration: 30,
      durationAuto: true,
      generateAudio: true,
      defaultGenerateAudio: true,
      seed: true,
      maxReferenceImages: 9,
      maxReferenceVideos: 3,
      maxReferenceFiles: 12,
    })
    expect(caps.aspectRatios).toEqual(['16:9', 'adaptive'])
    expect(caps.resolutions).toEqual(['480p', '720p'])
    expect(caps.maxReferenceImages).toBe(9)
    expect(caps.maxReferenceVideos).toBe(3)
    expect(caps.maxReferenceFiles).toBe(12)
    // -1 lives on durationAuto, not the discrete list.
    expect(caps.durations).toEqual([4, 5, 30])
    expect(caps.defaultAspectRatio).toBe('adaptive')
    expect(caps.defaultResolution).toBe('720p')
    expect(caps.defaultDuration).toBe(5)
    expect(caps.minDuration).toBe(4)
    expect(caps.maxDuration).toBe(30)
    expect(caps.durationAuto).toBe(true)
    expect(caps.generateAudio).toBe(true)
    expect(caps.defaultGenerateAudio).toBe(true)
    expect(caps.seed).toBe(true)
    expect(caps.sizeWire).toBe('size_as_aspect')
  })
})

describe('resolveVideoWireParams', () => {
  it('maps APIMart size_as_aspect: size carries aspect; no 4k', () => {
    const wire = resolveVideoWireParams(CAPS_SEEDANCE_25_APIMART, {
      aspectRatio: '16:9',
      resolution: '1080p',
      duration: 30,
      generateAudio: false,
    })
    expect(wire).toEqual({
      size: '16:9',
      aspectRatio: '16:9',
      resolution: '1080p',
      duration: 30,
      generateAudio: false,
    })
    expect(CAPS_SEEDANCE_25_APIMART.resolutions).not.toContain('4k')
    expect(CAPS_SEEDANCE_25_APIMART.resolutions).not.toContain('2k')
  })

  it('falls back to defaults for unknown aspect/resolution; clamps duration', () => {
    expect(defaultVideoAspectRatio(CAPS_SEEDANCE_25_APIMART)).toBe('adaptive')
    expect(defaultVideoResolution(CAPS_SEEDANCE_25_APIMART)).toBe('720p')
    expect(defaultVideoDuration(CAPS_SEEDANCE_25_APIMART)).toBe(5)
    expect(videoDurationRange(CAPS_SEEDANCE_25_APIMART)).toEqual({
      min: 4,
      max: 30,
      step: 1,
    })
    const wire = resolveVideoWireParams(CAPS_SEEDANCE_25_APIMART, {
      aspectRatio: 'nope',
      resolution: '4k',
      duration: 99,
    })
    expect(wire.size).toBe('adaptive')
    expect(wire.resolution).toBe('720p')
    // Out-of-range duration clamps to max (slider range), not default.
    expect(wire.duration).toBe(30)
  })

  it('accepts continuous slider values within min/max', () => {
    const wire = resolveVideoWireParams(CAPS_SEEDANCE_25_APIMART, {
      duration: 7,
    })
    expect(wire.duration).toBe(7)
  })

  it('includes -1 when durationAuto', () => {
    expect(videoDurationOptions(CAPS_SEEDANCE_25_APIMART)).toContain(-1)
    const wire = resolveVideoWireParams(CAPS_SEEDANCE_25_APIMART, {
      duration: -1,
    })
    expect(wire.duration).toBe(-1)
  })

  it('preserves Wan uppercase resolution enums', () => {
    const wire = resolveVideoWireParams(CAPS_WAN30_VIDEO_APIMART, {
      aspectRatio: '9:16',
      resolution: '1080P',
      duration: 5,
      generateAudio: true,
    })
    expect(wire.resolution).toBe('1080P')
    expect(wire.size).toBe('9:16')
  })
})

describe('video capability presets', () => {
  it('documents Seedance / Wan reference caps', () => {
    expect(CAPS_SEEDANCE_25_APIMART.maxReferenceImages).toBe(30)
    expect(CAPS_SEEDANCE_25_APIMART.maxReferenceVideos).toBe(10)
    expect(CAPS_SEEDANCE_25_APIMART.maxReferenceVideoDurationSec).toBe(30)
    expect(CAPS_SEEDANCE_25_APIMART.maxReferenceFiles).toBeUndefined()
    expect(CAPS_WAN30_VIDEO_APIMART.maxReferenceImages).toBe(10)
    expect(CAPS_WAN30_VIDEO_APIMART.maxReferenceVideos).toBe(5)
    expect(CAPS_WAN30_VIDEO_APIMART.maxReferenceVideoDurationSec).toBe(15)
    expect(CAPS_WAN30_VIDEO_APIMART.maxReferenceFiles).toBeUndefined()
  })
})
