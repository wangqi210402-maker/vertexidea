import { describe, expect, it } from 'vitest'
import { AppError } from '../../http/errors.js'
import type { ObjectStorePort } from '../../infra/object-store.js'
import {
  assertTenantObjectKey,
  normalizeUploadContentType,
  UploadService,
} from './upload-service.js'

const auth = {
  userId: 'u1',
  orgId: 'org1',
  projectId: 'proj1',
  tokenHash: 't',
  role: 'member' as const,
}

describe('upload-service ACL', () => {
  it('normalizes jpeg aliases', () => {
    expect(normalizeUploadContentType('image/jpg')).toBe('image/jpeg')
    expect(normalizeUploadContentType('IMAGE/PNG')).toBe('image/png')
  })

  it('allows tenant-scoped keys', () => {
    expect(() =>
      assertTenantObjectKey(auth, 'org1/proj1/assets/x.jpg'),
    ).not.toThrow()
  })

  it('rejects foreign keys', () => {
    expect(() =>
      assertTenantObjectKey(auth, 'other/proj1/assets/x.jpg'),
    ).toThrow(AppError)
  })
})

describe('upload-service library scene presign', () => {
  it('builds library/scenes/{sceneId}/{mediaId}.ext', async () => {
    let capturedKey = ''
    const objects: Pick<ObjectStorePort, 'presignPut'> = {
      async presignPut(input) {
        capturedKey = input.key
        return {
          key: input.key,
          putUrl: 'https://example.test/put',
          headers: { 'Content-Type': input.contentType },
        }
      },
    }
    const svc = new UploadService(objects as ObjectStorePort)
    const res = await svc.presign(auth, {
      kind: 'image',
      contentType: 'image/png',
      librarySceneId: 'lsc_1',
      libraryMediaId: 'lsm_1',
    })
    expect(capturedKey).toBe('org1/proj1/library/scenes/lsc_1/lsm_1.png')
    expect(res.key).toBe(capturedKey)
  })

  it('requires libraryMediaId with librarySceneId', async () => {
    const objects: Pick<ObjectStorePort, 'presignPut'> = {
      async presignPut() {
        throw new Error('should not presign')
      },
    }
    const svc = new UploadService(objects as ObjectStorePort)
    await expect(
      svc.presign(auth, {
        kind: 'image',
        contentType: 'image/jpeg',
        librarySceneId: 'lsc_1',
      }),
    ).rejects.toThrow(AppError)
  })
})
