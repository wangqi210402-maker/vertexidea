import type { ModuleManifest } from '@vertexidea/shared'

export const productsManifest = {
  id: 'products',
  title: '商品库',
  nav: { group: '资产', icon: 'package', order: 50 },
  features: [],
  layout: 'none',
} as const satisfies ModuleManifest
