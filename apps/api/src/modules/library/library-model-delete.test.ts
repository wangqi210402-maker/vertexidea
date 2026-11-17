import { describe, expect, it } from 'vitest'
import {
  libraryCategories,
  libraryModelSlots,
  libraryModels,
} from '@vertexidea/db'
import { AppError } from '../../http/errors.js'
import type { Db } from '../../infra/pg.js'
import { MemoryObjectStore, type ObjectStorePort } from '../../infra/object-store.js'
import type { ReadCache } from '../../infra/read-cache.js'
import type { AuthContext } from '../identity/auth-service.js'
import {
  collectLibraryModelObjectKeys,
  libraryModelAccess,
} from './library-model-delete.js'
import { LibraryService } from './library-service.js'

const auth: AuthContext = {
  userId: 'user-me',
  orgId: 'org1',
  projectId: 'proj1',
  role: 'member',
  sessionId: 'sess',
  tokenHash: 'hash',
}

type Row = Record<string, unknown>

function chain(rows: Row[]) {
  const q = {
    where() {
      return q
    },
    orderBy() {
      return q
    },
    limit(n: number) {
      return chain(rows.slice(0, n))
    },
    offset(n: number) {
      return chain(rows.slice(n))
    },
    then(
      resolve: (value: Row[]) => unknown,
      reject?: (reason: unknown) => unknown,
    ) {
      return Promise.resolve(rows).then(resolve, reject)
    },
  }
  return q
}

function harness(models: Row[], slots: Row[] = []) {
  const state = { models, slots }
  const deleted: string[] = []
  const db = {
    select() {
      return {
        from(table: unknown) {
          if (table === libraryModels) return chain(state.models)
          if (table === libraryModelSlots) return chain(state.slots)
          if (table === libraryCategories) return chain([])
          return chain([])
        },
      }
    },
    delete(table: unknown) {
      return {
        async where() {
          if (table === libraryModels) {
            state.models.length = 0
            state.slots.length = 0
          }
        },
      }
    },
  }
  const objects: Pick<ObjectStorePort, 'getSignedUrl' | 'delete'> = {
    async getSignedUrl(key: string) {
      return `https://signed.example/${key}`
    },
    async delete(key: string) {
      if (key.endsWith('/boom.jpg')) throw new Error('object missing')
      deleted.push(key)
    },
  }
  const hot = {
    async read<T>(opts: { load: () => Promise<T> }) {
      return opts.load()
    },
    async invalidate() {},
  }
  const svc = new LibraryService(
    db as unknown as Db,
    objects as ObjectStorePort,
    900,
    hot as unknown as ReadCache,
  )
  return { svc, state, deleted }
}

function model(overrides: Row = {}): Row {
  const now = new Date('2026-01-01T00:00:00.000Z')
  return {
    id: 'lbm_mine',
    orgId: 'org1',
    projectId: 'proj1',
    userId: 'user-me',
    origin: 'user',
    categoryId: null,
    code: null,
    name: '我的模特',
    notes: null,
    hair: null,
    vibe: null,
    suitable: null,
    coverObjectKey: 'org1/proj1/library/models/lbm_mine/cover.jpg',
    coverThumbObjectKey: 'org1/proj1/library/models/lbm_mine/cover-thumb.jpg',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

describe('library model access', () => {
  it('marks only the current user model as deletable', () => {
    expect(libraryModelAccess({ origin: 'user', userId: 'user-me' }, 'user-me')).toEqual({
      origin: 'user',
      deletable: true,
    })
    expect(libraryModelAccess({ origin: 'system', userId: 'user-me' }, 'user-me')).toEqual({
      origin: 'system',
      deletable: false,
    })
    expect(libraryModelAccess({ origin: 'user', userId: 'user-other' }, 'user-me')).toEqual({
      origin: 'user',
      deletable: false,
    })
  })

  it('keeps library keys and drops keys outside the project library', () => {
    expect(
      collectLibraryModelObjectKeys({
        orgId: 'org1',
        projectId: 'proj1',
        coverObjectKey: 'org1/proj1/library/models/m/cover.jpg',
        coverThumbObjectKey: 'org1/proj1/library/models/m/cover.jpg',
        slots: [
          {
            objectKey: 'org1/proj1/library/models/m/identity.jpg',
            thumbObjectKey: 'other/proj1/library/secret.jpg',
          },
        ],
      }),
    ).toEqual([
      'org1/proj1/library/models/m/cover.jpg',
      'org1/proj1/library/models/m/identity.jpg',
    ])
  })
})

describe('LibraryService model delete', () => {
  it('deletes the owner row, cascaded slots, and library object keys', async () => {
    const row = model()
    const { svc, state, deleted } = harness(
      [row],
      [
        {
          modelId: 'lbm_mine',
          objectKey: 'org1/proj1/library/models/lbm_mine/identity.jpg',
          thumbObjectKey: 'org1/proj1/library/models/lbm_mine/identity-thumb.jpg',
        },
        {
          modelId: 'lbm_mine',
          objectKey: 'other/proj1/library/leak.jpg',
          thumbObjectKey: null,
        },
      ],
    )
    await svc.deleteModel(auth, 'lbm_mine')
    expect(state.models).toEqual([])
    expect(state.slots).toEqual([])
    expect(deleted).toEqual([
      'org1/proj1/library/models/lbm_mine/cover.jpg',
      'org1/proj1/library/models/lbm_mine/cover-thumb.jpg',
      'org1/proj1/library/models/lbm_mine/identity.jpg',
      'org1/proj1/library/models/lbm_mine/identity-thumb.jpg',
    ])
  })

  it('rejects a builtin model even when the viewer is the seeded owner', async () => {
    const row = model({
      id: 'lbm_builtin_org1_proj1_M1',
      origin: 'system',
      code: 'M1',
      name: 'M1',
    })
    const { svc, state, deleted } = harness([row])
    await expect(svc.deleteModel(auth, row.id as string)).rejects.toMatchObject({
      message: '内置模特不能删除',
      status: 403,
    })
    expect(state.models).toEqual([row])
    expect(deleted).toEqual([])
  })

  it('rejects another member model', async () => {
    const row = model({ id: 'lbm_theirs', userId: 'user-other', name: '别人的' })
    const { svc, state, deleted } = harness([row])
    await expect(svc.deleteModel(auth, 'lbm_theirs')).rejects.toBeInstanceOf(AppError)
    await expect(svc.deleteModel(auth, 'lbm_theirs')).rejects.toMatchObject({
      message: '只能删除自己的模特',
    })
    expect(state.models).toHaveLength(1)
    expect(deleted).toEqual([])
  })

  it('returns not found when the model is missing', async () => {
    const { svc } = harness([])
    await expect(svc.deleteModel(auth, 'lbm_missing')).rejects.toMatchObject({
      message: '模型不存在',
      status: 404,
    })
  })

  it('keeps the row deleted when one object delete fails', async () => {
    const row = model({
      coverThumbObjectKey: 'org1/proj1/library/models/lbm_mine/boom.jpg',
    })
    const { svc, state, deleted } = harness([row])
    await svc.deleteModel(auth, 'lbm_mine')
    expect(state.models).toEqual([])
    expect(deleted).toEqual(['org1/proj1/library/models/lbm_mine/cover.jpg'])
  })

  it('lists builtin models as not deletable and the viewer model as deletable', async () => {
    const { svc } = harness([
      model({
        id: 'lbm_builtin_org1_proj1_M1',
        origin: 'system',
        userId: 'user-me',
        name: 'M1',
        code: 'M1',
      }),
      model({ id: 'lbm_mine', origin: 'user', userId: 'user-me', name: '我的' }),
      model({ id: 'lbm_theirs', origin: 'user', userId: 'user-other', name: '别人的' }),
    ])
    const page = await svc.listModels(auth, {})
    const byId = Object.fromEntries(page.items.map((item) => [item.id, item]))
    expect(byId.lbm_builtin_org1_proj1_M1).toMatchObject({
      origin: 'system',
      deletable: false,
    })
    expect(byId.lbm_mine).toMatchObject({ origin: 'user', deletable: true })
    expect(byId.lbm_theirs).toMatchObject({ origin: 'user', deletable: false })
  })
})

describe('MemoryObjectStore delete', () => {
  it('removes the stored object', async () => {
    const store = new MemoryObjectStore()
    await store.put({
      key: 'org1/proj1/library/models/m/cover.jpg',
      body: Buffer.from('img'),
      contentType: 'image/jpeg',
    })
    await store.delete('org1/proj1/library/models/m/cover.jpg')
    await expect(store.exists('org1/proj1/library/models/m/cover.jpg')).resolves.toBe(
      false,
    )
  })
})
