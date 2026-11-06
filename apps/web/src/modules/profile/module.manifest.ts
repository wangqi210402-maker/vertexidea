import type { ModuleManifest } from '@vertexidea/shared'

export const profileManifest = {
  id: 'profile',
  title: '个人中心',
  nav: { group: '系统', icon: 'user', order: 90 },
  features: [],
  layout: 'none',
} as const satisfies ModuleManifest
