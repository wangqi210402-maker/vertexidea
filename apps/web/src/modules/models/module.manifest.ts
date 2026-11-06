import type { ModuleManifest } from '@vertexidea/shared'

export const modelsManifest = {
  id: 'models',
  title: '模板中心',
  nav: { group: '资产', icon: 'layers', order: 60 },
  features: [],
  layout: 'none',
} as const satisfies ModuleManifest
