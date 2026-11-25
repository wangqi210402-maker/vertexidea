import { describe, expect, it } from 'vitest'
import {
  adminLedgerDayBounds,
  adminLedgerItemOptions,
  adminLedgerMatches,
  adminLedgerProjectOptions,
  classifyAdminLedger,
  parseAdminLedgerDay,
  formatPointsLedgerEntry,
  jobLedgerLabels,
  jobPlaceLabel,
  type AdminLedgerFlow,
} from './points-ledger-labels.js'

describe('jobLedgerLabels', () => {
  it('uses vertex product display name + category', () => {
    expect(jobLedgerLabels('effectgen', 'effect')).toEqual({
      projectName: '顶点替换',
      category: '顶点创想',
    })
    expect(jobPlaceLabel('effectgen', 'effect')).toBe('顶点创想 / 顶点替换')
    expect(jobPlaceLabel('videogen', 'generate')).toBe('视频生成')
    expect(jobPlaceLabel('videogen', 'creative')).toBe('视频生成 / 创意成片')
    expect(jobLedgerLabels('imagegen', 'one-to-one-replace')).toEqual({
      projectName: '顶点替换',
      category: '顶点创想',
    })
    expect(jobLedgerLabels('effectgen', 'white-bg')).toEqual({
      projectName: '白底图',
      category: '顶点创想',
    })
    expect(jobLedgerLabels('imagegen', 'white-bg')).toEqual({
      projectName: '白底图',
      category: '顶点创想',
    })
    expect(jobLedgerLabels('effectgen', 'model-white')).toEqual({
      projectName: '白底模特',
      category: '顶点创想',
    })
    expect(jobLedgerLabels('effectgen', 'buyer-show')).toEqual({
      projectName: '种草素材',
      category: '顶点创想',
    })
    expect(jobLedgerLabels('imagegen', 'buyer-show')).toEqual({
      projectName: '种草素材',
      category: '顶点创想',
    })
    expect(jobLedgerLabels('effectgen', 'model-studio')).toEqual({
      projectName: '虚拟模特',
      category: '顶点创想',
    })
    expect(jobLedgerLabels('imagegen', 'bg-replace')).toEqual({
      projectName: '白底模特',
      category: '顶点创想',
    })
    expect(jobLedgerLabels('imagegen', 'selling')).toEqual({
      projectName: '卖点合图',
      category: '生图',
    })
  })

  it('labels ordinary imagegen / videogen features', () => {
    expect(jobLedgerLabels('imagegen', 'creative')).toEqual({
      projectName: '创意生图',
      category: '生图',
    })
    expect(jobLedgerLabels('videogen', 'generate')).toEqual({
      projectName: '视频生成',
      category: '视频生成',
    })
    expect(jobLedgerLabels('videogen', 'creative')).toEqual({
      projectName: '创意成片',
      category: '视频生成',
    })
  })
})

describe('formatPointsLedgerEntry', () => {
  it('rewrites legacy Job debit rows', () => {
    expect(
      formatPointsLedgerEntry({
        id: 'led_1',
        delta: -40,
        balanceAfter: 100,
        reason: 'Job debit effectgen/effect',
        category: 'vertex_imagine',
        createdAt: '2026-11-09T01:03:00.000Z',
      }),
    ).toEqual({ projectName: '顶点替换', category: '顶点创想' })
  })

  it('maps legacy credit rows into Chinese', () => {
    expect(
      formatPointsLedgerEntry({
        id: 'led_seed',
        delta: 12800,
        balanceAfter: 12800,
        reason: 'Seed trial points',
        category: 'credit',
        createdAt: '2026-11-06T09:37:00.000Z',
      }),
    ).toEqual({ projectName: '试用积分', category: '入账' })
  })

  it('keeps already-friendly rows and maps legacy category keys', () => {
    expect(
      formatPointsLedgerEntry({
        id: 'led_2',
        delta: -30,
        balanceAfter: 70,
        reason: '创意生图',
        category: 'imagegen',
        createdAt: '2026-11-09T01:03:00.000Z',
      }),
    ).toEqual({ projectName: '创意生图', category: '生图' })
  })
})

const ADMIN_ROWS: Array<{
  delta: number
  reason: string
  category: string
  flow: AdminLedgerFlow
  projectName: string
  itemName: string
  note: string | null
}> = [
  {
    delta: -80,
    reason: '虚拟模特',
    category: '顶点创想',
    flow: 'debit',
    projectName: '顶点创想',
    itemName: '虚拟模特',
    note: null,
  },
  {
    delta: -40,
    reason: 'Job debit effectgen/model-studio',
    category: 'vertex_imagine',
    flow: 'debit',
    projectName: '顶点创想',
    itemName: '虚拟模特',
    note: null,
  },
  {
    delta: -30,
    reason: '创意生图',
    category: 'imagegen',
    flow: 'debit',
    projectName: '生图',
    itemName: '创意生图',
    note: null,
  },
  {
    delta: -40,
    reason: 'Job debit effectgen/effect',
    category: 'vertex_imagine',
    flow: 'debit',
    projectName: '顶点创想',
    itemName: '顶点替换',
    note: null,
  },
  {
    delta: 1000,
    reason: '微信充值',
    category: '充值',
    flow: 'recharge',
    projectName: '充值',
    itemName: '微信',
    note: null,
  },
  {
    delta: 500,
    reason: '支付宝充值',
    category: '充值',
    flow: 'recharge',
    projectName: '充值',
    itemName: '支付宝',
    note: null,
  },
  {
    delta: 200,
    reason: '活动补偿',
    category: '运营调整',
    flow: 'admin_grant',
    projectName: '运营调整',
    itemName: '',
    note: '活动补偿',
  },
  {
    delta: -50,
    reason: '误充纠正',
    category: '运营调整',
    flow: 'admin_deduct',
    projectName: '运营调整',
    itemName: '',
    note: '误充纠正',
  },
  {
    delta: 12800,
    reason: '试用积分',
    category: 'credit',
    flow: 'admin_grant',
    projectName: '运营调整',
    itemName: '',
    note: '试用积分',
  },
  {
    delta: 12800,
    reason: 'Seed trial points',
    category: 'credit',
    flow: 'admin_grant',
    projectName: '运营调整',
    itemName: '',
    note: '试用积分',
  },
]

describe('classifyAdminLedger', () => {
  it('labels recharge, debit, grant, and deduct', () => {
    for (const row of ADMIN_ROWS) {
      expect(classifyAdminLedger(row)).toEqual({
        flow: row.flow,
        projectName: row.projectName,
        itemName: row.itemName,
        note: row.note,
      })
    }
  })

  it('matches a row by the project and item it displays', () => {
    for (const row of ADMIN_ROWS) {
      expect(
        adminLedgerMatches(row, {
          flow: row.flow,
          project: row.projectName,
          item: row.itemName || undefined,
        }),
      ).toBe(true)
      expect(
        adminLedgerProjectOptions(row.flow).includes(row.projectName),
      ).toBe(true)
      if (row.itemName) {
        expect(adminLedgerItemOptions(row.flow).includes(row.itemName)).toBe(true)
      } else {
        expect(adminLedgerItemOptions(row.flow)).toEqual([])
      }
    }
  })

  it('does not treat wechat recharge as alipay', () => {
    const row = ADMIN_ROWS.find((entry) => entry.reason === '微信充值')!
    expect(adminLedgerMatches(row, { item: '支付宝' })).toBe(false)
    expect(adminLedgerMatches(row, { flow: 'debit' })).toBe(false)
  })

  it('bounds a custom Shanghai day range, including the last day', () => {
    expect(parseAdminLedgerDay('2026-11-18')).toBe('2026-11-18')
    expect(parseAdminLedgerDay('2026-02-31')).toBeNull()
    expect(parseAdminLedgerDay('18/11/2026')).toBeNull()
    const span = adminLedgerDayBounds('2026-11-18', '2026-11-18')
    expect(span.start?.toISOString()).toBe('2026-11-17T16:00:00.000Z')
    expect(span.end?.toISOString()).toBe('2026-11-18T16:00:00.000Z')
    const swapped = adminLedgerDayBounds('2026-11-20', '2026-11-18')
    expect(swapped.start?.toISOString()).toBe('2026-11-17T16:00:00.000Z')
    expect(swapped.end?.toISOString()).toBe('2026-11-20T16:00:00.000Z')
    expect(adminLedgerDayBounds(null, null)).toEqual({ start: null, end: null })
  })
})
