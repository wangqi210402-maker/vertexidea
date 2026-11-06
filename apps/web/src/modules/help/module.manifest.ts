import type { ModuleManifest } from '@vertexidea/shared'

export const helpManifest = {
  id: 'help',
  title: '帮助',
  nav: { group: '系统', icon: 'help', order: 100 },
  features: [],
  layout: 'none',
} as const satisfies ModuleManifest
