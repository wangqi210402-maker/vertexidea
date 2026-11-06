import type { ModuleManifest } from '@vertexidea/shared'

export const assetsManifest = {
  id: 'assets',
  title: '素材库',
  nav: { group: '资产', icon: 'folder', order: 70 },
  features: [],
  layout: 'none',
} as const satisfies ModuleManifest
