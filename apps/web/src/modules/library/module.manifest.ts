import type { ModuleManifest } from '@vertexidea/shared'

export const libraryManifest = {
  id: 'library',
  title: '资产库',
  nav: { group: '资产', icon: 'user', order: 65 },
  features: [],
  layout: 'none',
} as const satisfies ModuleManifest
