import { describe, expect, it } from 'vitest'
import { CAPS_NANO_BANANA_21 } from './image-capability-presets.js'
import {
  VERTEX_PRODUCTS,
  VERTEX_MODEL_STUDIO_CODE,
  VERTEX_REPLACE_CODE,
  VERTEX_WHITE_BG_CODE,
} from './vertex-products.js'
import type { ModelModality } from './channels.js'
import {
  costFenToPoints,
  fenToYuanInput,
  formatCostBesidePrice,
  knownModelCost,
  priceProductCostView,
  productCostViews,
  yuanInputToFen,
} from './model-cost.js'

const imageCaps = { ...CAPS_NANO_BANANA_21 } as Record<string, unknown>

function saved(
  channelId: string,
  modelKey: string,
  modality: ModelModality,
  fen: number,
  tiers?: Record<string, number>,
) {
  return knownModelCost({
    channelId,
    modelKey,
    modality,
    capabilities: modality === 'image' ? imageCaps : { vision: true },
    card: { fen, tiers: tiers ?? null },
  })
}

describe('yuan input', () => {
  it('keeps two decimal places as fen', () => {
    expect(yuanInputToFen('0.15')).toBe(15)
    expect(yuanInputToFen('1')).toBe(100)
    expect(yuanInputToFen('0.1')).toBe(10)
    expect(yuanInputToFen('1.234')).toBeNull()
    expect(fenToYuanInput(15)).toBe('0.15')
    expect(costFenToPoints(15)).toBe(15)
    expect(formatCostBesidePrice(15)).toBe('¥0.15 · 15 积分')
  })
})

describe('product cost', () => {
  it('gives every product a default submit', () => {
    for (const product of VERTEX_PRODUCTS) {
      expect(productCostViews(product.code).length).toBeGreaterThan(0)
    }
  })

  it('prices one white-bg task, and keeps recognition off that total', () => {
    const [view] = productCostViews(VERTEX_WHITE_BG_CODE)
    expect(view?.units).toBe(1)
    const priced = priceProductCostView(view!, [
      saved('deepseek', 'deepseek-flash', 'text', 2),
      saved('apimart', 'gemini-nano-banana-2.1', 'image', 15, {
        '1K': 8,
        '2K': 15,
        '4K': 30,
      }),
    ])
    expect(priced.lines.find((line) => line.scope === 'task')?.calls).toBe(1)
    expect(priced.lines.find((line) => line.scope === 'order')?.lineFen).toBe(2)
    expect(priced.totalFen).toBe(15)
    expect(priced.perUnitFen).toBe(15)
  })

  it('leaves the sum open when a path is missing a cost', () => {
    const front = productCostViews(VERTEX_REPLACE_CODE).find((view) => view.id === 'front')
    const priced = priceProductCostView(front!, [
      saved('deepseek', 'deepseek-flash', 'text', 2),
    ])
    expect(priced.totalFen).toBeNull()
    expect(priced.perUnitFen).toBeNull()
    expect(priced.lines.some((line) => line.missing)).toBe(true)
  })

  it('prices the rear path as the 1k base plus the selected upscale', () => {
    const rear = productCostViews(VERTEX_REPLACE_CODE).find((view) => view.id === 'rear')
    expect(rear?.lines.map((line) => line.resolution)).toEqual([null, '1k', '2K'])
    const oneK = productCostViews(VERTEX_REPLACE_CODE, '1K').find(
      (view) => view.id === 'rear',
    )
    expect(oneK?.lines.map((line) => line.resolution)).toEqual([null, '1k'])
    const fourK = productCostViews(VERTEX_REPLACE_CODE, '4K').find(
      (view) => view.id === 'rear',
    )
    expect(fourK?.lines.map((line) => line.resolution)).toEqual([null, '1k', '4K'])
  })

  it('prices a 4K white-bg task as one still', () => {
    const [view] = productCostViews(VERTEX_WHITE_BG_CODE, '4K')
    const priced = priceProductCostView(view!, [
      saved('apimart', 'gemini-nano-banana-2.1', 'image', 15, {
        '1K': 8,
        '2K': 15,
        '4K': 30,
      }),
    ])
    expect(priced.totalFen).toBe(30)
    expect(priced.lines.find((line) => line.scope === 'task')?.calls).toBe(1)
  })

  it('prices a virtual-model still on the GPT Image 2.6 tier token', () => {
    const [view] = productCostViews(VERTEX_MODEL_STUDIO_CODE, '2K')
    const still = view?.lines.find((line) => line.scope === 'task')
    expect(still?.modelKey).toBe('gpt-image-2.6-sunburst')
    expect(still?.resolution).toBe('2k')
  })
})
