import { describe, expect, it } from 'vitest'
import { jobs, type ReplicaPacketFileRow, type ReplicaPacketRow } from '@vertexidea/db'
import { isStepUnlocked } from '../../../../../../shoes-xqy/packages/shared/src/state-machine.ts'
import { isReplicaStepUnlocked } from '../../../../../../shoes-xqy/apps/web/src/fkt/types.ts'
import type { Db } from '../../infra/pg.js'
import { reconcilePacket } from './access.js'
import {
  applyPacketEvent,
  packetExportRefusal,
  settlePacketPhase,
  transitionPacket,
  type PacketJobSnapshot,
} from './packet-phase.js'

function succeeded(count: number): PacketJobSnapshot[] {
  return Array.from({ length: count }, () => ({ status: 'succeeded', errorMessage: null }))
}

function packet(state: string): ReplicaPacketRow {
  return {
    id: 'pkt_97b872f0e78e767a10088b4e',
    orgId: 'org_demo',
    projectId: 'proj_demo',
    userId: 'user_demo',
    name: '测试',
    state,
    sellerText: '',
    shopUrl: null,
    fields: {},
    spec: {},
    productId: 'prd_1',
    productPhotoKeys: [],
    paramImage: false,
    template: null,
    copies: [],
    imageText: [],
    imageTextUndo: [],
    detailUndo: [],
    export: null,
    errorMessage: null,
    origin: 'packet',
    detailTemplateId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  }
}

function file(index: number): ReplicaPacketFileRow {
  return {
    id: `file_${index}`,
    packetId: 'pkt_97b872f0e78e767a10088b4e',
    orgId: 'org_demo',
    projectId: 'proj_demo',
    relativePath: `排版/${index}.jpg`,
    kind: 'image',
    role: 'detail',
    objectKey: `obj/${index}.jpg`,
    textBody: null,
    regenerate: true,
    approved: true,
    sortIndex: index,
    jobId: `job_${index}`,
    previousJobId: null,
    createdAt: new Date(),
  }
}

function fakeDb(jobRows: PacketJobSnapshot[]) {
  const updates: Array<Record<string, unknown>> = []
  const db = {
    select() {
      let table: unknown
      const node = {
        from(next: unknown) {
          table = next
          return node
        },
        where() {
          if (table === jobs) return Promise.resolve(jobRows)
          return Promise.resolve([])
        },
      }
      return node
    },
    update() {
      const node = {
        set(values: Record<string, unknown>) {
          updates.push(values)
          return node
        },
        where() {
          return Promise.resolve()
        },
      }
      return node
    },
  }
  return { db: db as unknown as Db, updates }
}

describe('packet phase', () => {
  it('lifts a saved product with finished jobs to reviewing', () => {
    const jobsDone = succeeded(17)
    expect(settlePacketPhase('product_ready', jobsDone)).toBe('reviewing')
    expect(packetExportRefusal('reviewing')).toBeNull()
  })

  it('does not walk a finished packet back when the product is saved again', () => {
    expect(applyPacketEvent('reviewing', 'PRODUCT_SAVED')).toBe('reviewing')
    expect(applyPacketEvent('packed', 'PRODUCT_SAVED')).toBe('packed')
    expect(applyPacketEvent('generating', 'PRODUCT_SAVED')).toBe('generating')
    expect(applyPacketEvent('learned', 'PRODUCT_SAVED')).toBe('product_ready')
    expect(applyPacketEvent('failed', 'PRODUCT_SAVED')).toBe('product_ready')
  })

  it('keeps an in-flight generation and refuses export', () => {
    const phase = settlePacketPhase('reviewing', [
      { status: 'succeeded' },
      { status: 'running' },
    ])
    expect(phase).toBe('generating')
    expect(packetExportRefusal(phase)).toBe('生成还没完成，不能打包')
    expect(settlePacketPhase('generating', [{ status: 'queued' }, { status: 'partial' }])).toBe(
      'generating',
    )
  })

  it('records total failure without opening export', () => {
    const phase = settlePacketPhase('generating', [
      { status: 'failed', errorMessage: '上游失败' },
      { status: 'cancelled' },
    ])
    expect(phase).toBe('failed')
    expect(packetExportRefusal(phase)).toBe('生成还没完成，不能打包')
  })

  it('leaves a packed packet packed when nothing new is running', () => {
    expect(settlePacketPhase('packed', succeeded(17))).toBe('packed')
    expect(settlePacketPhase('packing', [])).toBe('packing')
  })

  it('starts another generation from review and returns to review when that run finishes', () => {
    expect(applyPacketEvent('reviewing', 'GENERATION_STARTED')).toBe('generating')
    expect(applyPacketEvent('packed', 'GENERATION_STARTED')).toBe('generating')
    expect(applyPacketEvent('failed', 'GENERATION_STARTED')).toBe('generating')
    expect(settlePacketPhase('generating', succeeded(3))).toBe('reviewing')
  })

  it('sends a replaced packet back to learned', () => {
    expect(applyPacketEvent('packed', 'FILES_COMMITTED')).toBe('learned')
    expect(applyPacketEvent('reviewing', 'FILES_COMMITTED')).toBe('learned')
    expect(settlePacketPhase('learned', [])).toBe('learned')
  })

  it('writes reviewing for a product_ready packet whose 17 jobs already succeeded', async () => {
    const current = packet('product_ready')
    const { db, updates } = fakeDb(succeeded(17))
    const next = await reconcilePacket(
      db,
      current,
      Array.from({ length: 17 }, (_, index) => file(index)),
    )
    expect(next.state).toBe('reviewing')
    expect(next.errorMessage).toBeNull()
    expect(updates).toEqual([
      expect.objectContaining({ state: 'reviewing', errorMessage: null }),
    ])
  })

  it('keeps export closed after total failure and leaves generation reachable', () => {
    expect(isReplicaStepUnlocked('export', 'failed')).toBe(false)
    expect(isReplicaStepUnlocked('generate', 'failed')).toBe(true)
    expect(isReplicaStepUnlocked('pack', 'failed')).toBe(true)
    expect(isReplicaStepUnlocked('product', 'failed')).toBe(true)
    expect(isReplicaStepUnlocked('template', 'failed')).toBe(false)
    expect(isReplicaStepUnlocked('template', 'failed', 'template')).toBe(true)
    expect(isReplicaStepUnlocked('pack', 'learned', 'template')).toBe(false)
    expect(isReplicaStepUnlocked('export', 'reviewing')).toBe(true)
    expect(isReplicaStepUnlocked('export', 'product_ready')).toBe(false)
    expect(isStepUnlocked('export', 'failed')).toBe(false)
    expect(isStepUnlocked('render', 'failed')).toBe(true)
    expect(isStepUnlocked('packet', 'failed')).toBe(true)
    expect(isStepUnlocked('packet', 'failed', 'template')).toBe(false)
    expect(isStepUnlocked('product', 'failed')).toBe(true)
    expect(isStepUnlocked('template', 'failed')).toBe(false)
    expect(isStepUnlocked('template', 'learned', 'template')).toBe(true)
    expect(isStepUnlocked('export', 'reviewing')).toBe(true)
    expect(isStepUnlocked('export', 'packing')).toBe(true)
  })

  it('does not write when a reviewed packet is saved again', async () => {
    const current = packet('reviewing')
    const { db, updates } = fakeDb([])
    const phase = await transitionPacket(db, current, 'PRODUCT_SAVED')
    expect(phase).toBe('reviewing')
    expect(updates).toEqual([])
  })
})
