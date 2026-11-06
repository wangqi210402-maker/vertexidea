import { describe, expect, it } from 'vitest'
import type { ModuleRegistry } from '../../modules/manifest.js'
import { buildModuleIndex, resolveFeatureRoute } from './registry.js'

const registry: ModuleRegistry = [
  {
    id: 'imagegen',
    title: '生图',
    nav: { group: '生成', icon: 'image', order: 30 },
    features: [
      { id: 'creative', title: '创意生图', route: 'creative', status: 'skeleton' },
      { id: 'bg-replace', title: '背景替换', route: 'bg-replace', status: 'skeleton' },
      { id: 'product-set', title: '商品套图', route: 'product-set', status: 'skeleton' },
      { id: 'selling', title: '卖点合图', route: 'selling', status: 'skeleton' },
    ],
    defaultFeature: 'creative',
    layout: 'feature-tabs',
  },
  {
    id: 'workbench',
    title: '工作台',
    nav: { group: '首页', icon: 'home', order: 10 },
    features: [],
    layout: 'none',
  },
  {
    id: 'videogen',
    title: '视频',
    nav: { group: '生成', icon: 'video', order: 40 },
    features: [
      { id: 'generate', title: '生成', route: 'generate', status: 'skeleton' },
    ],
    defaultFeature: 'generate',
    layout: 'feature-tabs',
  },
]

describe('buildModuleIndex', () => {
  it('orders modules by nav.order and indexes features', () => {
    const index = buildModuleIndex(registry)
    expect(index.ordered.map((m) => m.id)).toEqual([
      'workbench',
      'imagegen',
      'videogen',
    ])
    expect(index.byId.get('imagegen')?.title).toBe('生图')
    expect(index.featureByKey.get('imagegen/bg-replace')?.title).toBe('背景替换')
  })
})

describe('resolveFeatureRoute', () => {
  const index = buildModuleIndex(registry)

  it('resolves explicit feature id', () => {
    const resolved = resolveFeatureRoute(index, 'imagegen', 'creative')
    expect(resolved?.path).toBe('/imagegen/creative')
    expect(resolved?.feature.id).toBe('creative')
  })

  it('resolves by route segment', () => {
    const resolved = resolveFeatureRoute(index, 'imagegen', 'bg-replace')
    expect(resolved?.feature.id).toBe('bg-replace')
  })

  it('falls back to defaultFeature when feature omitted', () => {
    const resolved = resolveFeatureRoute(index, 'imagegen')
    expect(resolved?.feature.id).toBe('creative')
    expect(resolved?.path).toBe('/imagegen/creative')
  })

  it('resolves module with no features', () => {
    const resolved = resolveFeatureRoute(index, 'workbench')
    expect(resolved?.path).toBe('/workbench')
    expect(resolved?.module.id).toBe('workbench')
  })

  it('returns null for unknown module or feature', () => {
    expect(resolveFeatureRoute(index, 'nope')).toBeNull()
    expect(resolveFeatureRoute(index, 'imagegen', 'missing')).toBeNull()
  })
})
