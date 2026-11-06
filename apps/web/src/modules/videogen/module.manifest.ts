import type { ModuleManifest } from '@vertexidea/shared'

export const videogenManifest = {
  id: 'videogen',
  title: '视频生成',
  nav: { group: '生成', icon: 'video', order: 40 },
  features: [
    { id: 'generate', title: '生成', route: 'generate', status: 'live', order: 1 },
    { id: 'edit', title: '编辑', route: 'edit', status: 'live', order: 2 },
    { id: 'result', title: '结果', route: 'result', status: 'live', order: 3 },
  ],
  defaultFeature: 'generate',
  layout: 'segments',
} as const satisfies ModuleManifest
