import type { ModuleManifest } from '@vertexidea/shared'

export const replicateManifest = {
  id: 'replicate',
  title: '详情页复刻',
  nav: { group: '首页', icon: 'copy', order: 20 },
  features: [
    { id: 'pack', title: '数据包', route: 'pack', status: 'live', order: 1 },
    { id: 'product', title: '新产品', route: 'product', status: 'live', order: 2 },
    { id: 'template', title: '模板', route: 'template', status: 'live', order: 3 },
    { id: 'generate', title: '复刻生成', route: 'generate', status: 'live', order: 4 },
    { id: 'export', title: '打包导出', route: 'export', status: 'live', order: 5 },
  ],
  defaultFeature: 'pack',
  layout: 'wizard',
} as const satisfies ModuleManifest
