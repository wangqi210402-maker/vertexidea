import { describe, expect, it } from 'vitest'
import {
  formatPointsLedgerEntry,
  jobLedgerLabels,
} from './points-ledger-labels.js'

describe('jobLedgerLabels', () => {
  it('uses vertex product display name + category', () => {
    expect(jobLedgerLabels('effectgen', 'effect')).toEqual({
      projectName: '顶点替换',
      category: '顶点创想',
    })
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
      projectName: '买家秀',
      category: '顶点创想',
    })
    expect(jobLedgerLabels('imagegen', 'buyer-show')).toEqual({
      projectName: '买家秀',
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
