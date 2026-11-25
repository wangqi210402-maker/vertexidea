import type { ModuleManifest } from '@vertexidea/shared'

export const imagegenManifest = {
  id: 'imagegen',
  title: '生图',
  nav: { group: '生成', icon: 'image', order: 30 },
  features: [
    {
      id: 'one-to-one-replace',
      title: '商品替换',
      route: 'one-to-one-replace',
      status: 'live',
      order: 1,
      description: '效果图换鞋（顶点替换）',
    },
    {
      id: 'product-set',
      title: '商品套图',
      route: 'product-set',
      status: 'live',
      order: 2,
      description: '商品或素材一键套图',
    },
    {
      id: 'creative',
      title: '创意生图',
      route: 'creative',
      status: 'live',
      order: 3,
      description: '参考生图 / 文生图',
    },
    {
      id: 'bg-replace',
      title: '白底模特',
      route: 'bg-replace',
      status: 'live',
      order: 4,
      description: '商品 + 模特，可选服装，每次由模型写一张站姿和一张坐姿',
    },
    {
      id: 'buyer-show',
      title: '种草素材',
      route: 'buyer-show',
      status: 'live',
      order: 5,
      description: '商品图生成多张种草素材，可附模特、服装和场景',
    },
    {
      id: 'white-bg',
      title: '白底图',
      route: 'white-bg',
      status: 'live',
      order: 6,
      description: '同一型号白底主图，默认 1 次按勾选角度出齐',
    },
  ],
  defaultFeature: 'one-to-one-replace',
  layout: 'feature-tabs',
} as const satisfies ModuleManifest
