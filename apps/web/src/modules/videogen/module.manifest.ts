import type { ModuleManifest } from '@vertexidea/shared'

export const videogenManifest = {
  id: 'videogen',
  title: '视频生成',
  nav: { group: '生成', icon: 'video', order: 40 },
  features: [
    { id: 'generate', title: '生成', route: 'generate', status: 'live', order: 1 },
    {
      id: 'creative',
      title: '创意成片',
      route: 'creative',
      status: 'live',
      order: 2,
    },
  ],
  defaultFeature: 'generate',
  layout: 'none',
} as const satisfies ModuleManifest
