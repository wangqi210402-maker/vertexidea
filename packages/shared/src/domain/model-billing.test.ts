import { describe, expect, it } from 'vitest'
import { CAPS_NANO_BANANA_21 } from './image-capability-presets.js'
import {
  billUnitFor,
  buildInitialPriceCard,
  quoteChannelModel,
} from './model-billing.js'
import { CAPS_SEEDANCE_25_APIMART } from './video-capability-presets.js'
import { parseTextCapabilities, textCapabilityLabels } from './text-capabilities.js'

const imageCaps = { ...CAPS_NANO_BANANA_21 } as Record<string, unknown>
const videoCaps = { ...CAPS_SEEDANCE_25_APIMART } as Record<string, unknown>

describe('quoteChannelModel', () => {
  it('bills an image at the requested resolution times count', () => {
    const outcome = quoteChannelModel({
      modality: 'image',
      capabilities: imageCaps,
      card: { points: 1, tiers: { '1K': 1, '2K': 3, '4K': 8 } },
      request: { resolution: '4K', count: 2 },
    })
    expect(outcome).toEqual({
      ok: true,
      points: 16,
      billUnit: 'per_image',
      tier: '4K',
      quantity: 2,
      unitPoints: 8,
    })
  })

  it('uses the capability default resolution when the request omits one', () => {
    const outcome = quoteChannelModel({
      modality: 'image',
      capabilities: imageCaps,
      card: { points: 1, tiers: { '1K': 1, '2K': 3, '4K': 8 } },
    })
    expect(outcome.ok).toBe(true)
    if (outcome.ok) expect(outcome.tier).toBe('1K')
  })

  it('rejects a resolution the capability table does not list', () => {
    const outcome = quoteChannelModel({
      modality: 'image',
      capabilities: imageCaps,
      card: { points: 1, tiers: { '1K': 1, '2K': 3, '4K': 8 } },
      request: { resolution: '1k' },
    })
    expect(outcome).toMatchObject({ ok: false, code: 'unknown_resolution' })
  })

  it('rejects a listed resolution that has no price', () => {
    const outcome = quoteChannelModel({
      modality: 'image',
      capabilities: imageCaps,
      card: { points: 1, tiers: { '1K': 1, '2K': 3 } },
      request: { resolution: '4K' },
    })
    expect(outcome).toMatchObject({ ok: false, code: 'tier_unpriced' })
  })

  it('rejects a non-positive image count', () => {
    const outcome = quoteChannelModel({
      modality: 'image',
      capabilities: imageCaps,
      card: { points: 1, tiers: { '1K': 1, '2K': 3, '4K': 8 } },
      request: { resolution: '1K', count: 0 },
    })
    expect(outcome).toMatchObject({ ok: false, code: 'bad_count' })
  })

  it('bills video seconds at the resolution rate and clamps to the model max', () => {
    const outcome = quoteChannelModel({
      modality: 'video',
      capabilities: videoCaps,
      card: { points: 6, tiers: { '480p': 2, '720p': 6, '1080p': 10 } },
      request: { resolution: '720p', durationSec: 100 },
    })
    expect(outcome).toEqual({
      ok: true,
      points: 180,
      billUnit: 'per_second',
      tier: '720p',
      quantity: 30,
      unitPoints: 6,
    })
  })

  it('reserves the model maximum when duration is automatic', () => {
    const outcome = quoteChannelModel({
      modality: 'video',
      capabilities: videoCaps,
      card: { points: 6, tiers: { '480p': 2, '720p': 6, '1080p': 10 } },
      request: { durationSec: -1 },
    })
    expect(outcome.ok).toBe(true)
    if (outcome.ok) {
      expect(outcome.tier).toBe('720p')
      expect(outcome.quantity).toBe(30)
      expect(outcome.points).toBe(180)
    }
  })

  it('rejects per-second billing without a duration', () => {
    const outcome = quoteChannelModel({
      modality: 'video',
      capabilities: videoCaps,
      card: { points: 6, tiers: { '480p': 2, '720p': 6, '1080p': 10 } },
      request: { resolution: '480p' },
    })
    expect(outcome).toMatchObject({ ok: false, code: 'duration_required' })
  })

  it('keeps a model with no resolutions on a single per-call price', () => {
    expect(billUnitFor('image', {})).toBe('per_call')
    const outcome = quoteChannelModel({
      modality: 'image',
      capabilities: {},
      card: { points: 2, tiers: { '4K': 99 } },
      request: { resolution: '4K', count: 4 },
    })
    expect(outcome).toMatchObject({
      ok: true,
      points: 2,
      billUnit: 'per_call',
      quantity: 1,
    })
  })

  it('bills text per call and ignores resolution', () => {
    const outcome = quoteChannelModel({
      modality: 'text',
      capabilities: { vision: true },
      card: { points: 3, tiers: null },
      request: { resolution: '4K' },
    })
    expect(outcome).toMatchObject({ ok: true, points: 3, billUnit: 'per_call' })
  })
})

describe('buildInitialPriceCard', () => {
  it('copies an image default onto every resolution', () => {
    const card = buildInitialPriceCard({
      modality: 'image',
      capabilities: imageCaps,
      defaultPoints: 2,
    })
    expect(card.billUnit).toBe('per_image')
    expect(card.tiers).toEqual({ '1K': 2, '2K': 2, '4K': 2 })
    expect(card.points).toBe(2)
  })

  it('treats a video default as points per second', () => {
    const card = buildInitialPriceCard({
      modality: 'video',
      capabilities: videoCaps,
      defaultPoints: 6,
    })
    expect(card.billUnit).toBe('per_second')
    expect(card.tiers).toEqual({ '480p': 6, '720p': 6, '1080p': 6 })
    expect(card.points).toBe(6)
  })

  it('leaves a model without resolutions on per-call points', () => {
    const card = buildInitialPriceCard({
      modality: 'video',
      capabilities: { generateAudio: true },
      defaultPoints: 30,
    })
    expect(card).toEqual({ billUnit: 'per_call', points: 30, tiers: null })
  })
})

describe('text capabilities', () => {
  it('labels only the flags that are on', () => {
    const caps = parseTextCapabilities({
      vision: true,
      thinking: true,
      videoUnderstand: false,
    })
    expect(textCapabilityLabels(caps)).toEqual(['视觉', '思考'])
    expect(textCapabilityLabels(parseTextCapabilities({}))).toEqual([])
  })
})
