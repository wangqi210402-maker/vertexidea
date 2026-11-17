import type { ModuleManifest } from '@vertexidea/shared'

export const walletManifest = {
  id: 'wallet',
  title: '钱包',
  nav: { group: '系统', icon: 'wallet', order: 85 },
  defaultFeature: 'home',
  features: [
    {
      id: 'home',
      title: '钱包',
      route: '',
      status: 'live',
      order: 0,
    },
    {
      id: 'recharge',
      title: '充值',
      route: 'recharge',
      status: 'live',
      order: 1,
    },
    {
      id: 'pay',
      title: '支付',
      route: 'pay',
      status: 'live',
      order: 2,
    },
    {
      id: 'ledger',
      title: '积分明细',
      route: 'ledger',
      status: 'live',
      order: 3,
    },
    {
      id: 'orders',
      title: '充值记录',
      route: 'orders',
      status: 'live',
      order: 4,
    },
  ],
  layout: 'none',
} as const satisfies ModuleManifest
