import { describe, expect, it } from 'vitest'
import { AppError } from '../../http/errors.js'
import {
  assertTenantObjectKey,
  normalizeUploadContentType,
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
