import type { ModuleManifest } from '@vertexidea/shared'

export const workbenchManifest = {
  id: 'workbench',
  title: '工作台',
  nav: { group: '首页', icon: 'home', order: 10 },
  features: [],
  layout: 'none',
} as const satisfies ModuleManifest
