import type { ModuleManifest } from '@vertexidea/shared'

export const jobsManifest = {
  id: 'jobs',
  title: '任务中心',
  nav: { group: '系统', icon: 'list', order: 80 },
  features: [],
  layout: 'none',
} as const satisfies ModuleManifest
