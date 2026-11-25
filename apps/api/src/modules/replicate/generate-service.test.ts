import { describe, expect, it, vi } from 'vitest'
import {
  jobOutputs,
  jobs,
  replicaPacketFiles,
  replicaPackets,
  type ReplicaPacketFileRow,
  type ReplicaPacketRow,
} from '@vertexidea/db'
import { JobRole, type Job } from '@vertexidea/shared'
import type { Db } from '../../infra/pg.js'
import type { ObjectStorePort } from '../../infra/object-store.js'
import type { AuthContext } from '../identity/auth-service.js'
import type { JobService } from '../jobs/job-service.js'
import type { PacketService } from './packet-service.js'
import { GenerateService } from './generate-service.js'

const auth = {
  userId: 'user_demo',
  orgId: 'org_demo',
  projectId: 'proj_demo',
  role: 'admin',
  sessionId: 'sess',
  tokenHash: 'hash',
} as AuthContext

function packet(): ReplicaPacketRow {
  return {
    id: 'pkt_1',
    orgId: auth.orgId,
    projectId: auth.projectId,
    userId: auth.userId,
    name: '测试',
    state: 'product_ready',
    sellerText: '',
    shopUrl: null,
    fields: {},
    spec: { 品牌: '11' },
    productId: 'prd_1',
    productPhotoKeys: ['products/cover.jpg'],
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

function file(id: string, key: string, previousJobId: string | null): ReplicaPacketFileRow {
  return {
    id,
    packetId: 'pkt_1',
    orgId: auth.orgId,
    projectId: auth.projectId,
    relativePath: `${id}.jpg`,
    kind: 'image',
    role: 'detail',
    objectKey: key,
    textBody: null,
    regenerate: true,
    approved: false,
    sortIndex: 0,
    jobId: previousJobId,
    previousJobId: null,
    createdAt: new Date(),
  }
}

function fakeDb(rows: ReplicaPacketFileRow[]) {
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
          return node
        },
        limit() {
          if (table === replicaPackets) return Promise.resolve([packet()])
          return Promise.resolve([])
        },
        orderBy() {
          if (table === replicaPacketFiles) return Promise.resolve(rows)
          return Promise.resolve([])
        },
        then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
          const value = table === jobs || table === jobOutputs ? [] : []
          return Promise.resolve(value).then(resolve, reject)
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

describe('GenerateService.generate', () => {
  it('opens one batch and points each file at its own unit', async () => {
    const files = [
      file('file_a', 'packets/a.jpg', 'job_old_a'),
      file('file_b', 'packets/b.jpg', null),
      file('file_c', 'packets/c.jpg', 'job_old_c'),
    ]
    const { db, updates } = fakeDb(files)
    const create = vi.fn()
    const createBatch = vi.fn(async () => {
      return {
        id: 'job_batch',
        module: 'replicate',
        feature: 'generate',
        status: 'queued',
        progress: 0,
        costPoints: 24,
        expectedOutputCount: 3,
        role: JobRole.Batch,
        parentId: null,
        units: [
          { id: 'job_a', index: 0, status: 'queued', progress: 0, outputs: [] },
          { id: 'job_b', index: 1, status: 'queued', progress: 0, outputs: [] },
          { id: 'job_c', index: 2, status: 'queued', progress: 0, outputs: [] },
        ],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        input: {},
        outputs: [],
      } satisfies Job
    })
    const service = new GenerateService(
      db,
      { getSignedUrl: async () => null } as ObjectStorePort,
      { create, createBatch } as unknown as JobService,
      { view: async () => ({ id: 'pkt_1' }) } as unknown as PacketService,
      60,
    )

    await service.generate(auth, 'pkt_1', { fileIds: ['file_a', 'file_b', 'file_c'] })

    expect(create).not.toHaveBeenCalled()
    expect(createBatch).toHaveBeenCalledTimes(1)
    const body = createBatch.mock.calls[0]?.[1] as {
      module: string
      feature: string
      items: Array<{ input: { fileId: string; sourceObjectKey: string; count: number } }>
    }
    expect(body.module).toBe('replicate')
    expect(body.feature).toBe('generate')
    expect(body.items.map((item) => item.input.fileId)).toEqual(['file_a', 'file_b', 'file_c'])
    expect(body.items.map((item) => item.input.sourceObjectKey)).toEqual([
      'packets/a.jpg',
      'packets/b.jpg',
      'packets/c.jpg',
    ])
    expect(body.items.every((item) => item.input.count === 1)).toBe(true)
    expect(updates).toEqual([
      expect.objectContaining({ state: 'generating', errorMessage: null }),
      { jobId: 'job_a', previousJobId: 'job_old_a', approved: false },
      { jobId: 'job_b', previousJobId: null, approved: false },
      { jobId: 'job_c', previousJobId: 'job_old_c', approved: false },
    ])
  })
})
