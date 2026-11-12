import type { AssetKind, PresignUploadRequest, PresignUploadResponse } from '@vertexidea/shared'
import { AppError } from '../../http/errors.js'
import { newId } from '../../infra/ids.js'
import type { ObjectStorePort } from '../../infra/object-store.js'
import type { AuthContext } from '../identity/auth-service.js'

/** Max upload bytes (presign / putProxy / Fastify bodyLimit). */
export const UPLOAD_MAX_BYTES = 50 * 1024 * 1024

const IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
])
const VIDEO_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
])

export function normalizeUploadContentType(raw: string | undefined): string {
  const t = String(raw ?? '')
    .split(';')[0]
    ?.trim()
    .toLowerCase() ?? ''
  if (!t || t === 'application/octet-stream') return 'image/jpeg'
  if (t === 'image/jpg' || t === 'image/pjpeg') return 'image/jpeg'
  return t
}

function extFor(contentType: string): string {
  switch (contentType) {
    case 'image/png':
      return 'png'
    case 'image/webp':
      return 'webp'
    case 'image/gif':
      return 'gif'
    case 'video/mp4':
      return 'mp4'
    case 'video/webm':
      return 'webm'
    case 'video/quicktime':
      return 'mov'
    default:
      return 'jpg'
  }
}

export function assertUploadMime(
  kind: AssetKind,
  contentType: string,
  contentLength?: number,
): void {
  if (contentLength != null && contentLength > UPLOAD_MAX_BYTES) {
    throw AppError.validation('file too large')
  }
  if (contentLength != null && contentLength <= 0) {
    throw AppError.validation('file empty')
  }
  if (kind === 'video') {
    if (!VIDEO_TYPES.has(contentType) && !IMAGE_TYPES.has(contentType)) {
      throw AppError.validation('unsupported video/image mime')
    }
    return
  }
  if (kind === 'image' || kind === 'other') {
    if (!IMAGE_TYPES.has(contentType)) {
      throw AppError.validation('unsupported image mime')
    }
    return
  }
  // file / other: allow images + generic octet later
  if (!IMAGE_TYPES.has(contentType) && contentType !== 'application/octet-stream') {
    throw AppError.validation('unsupported mime')
  }
}

export function assertTenantObjectKey(
  auth: AuthContext,
  key: string,
): void {
  const prefix = `${auth.orgId}/${auth.projectId}/`
  if (!key || key.includes('..') || key.startsWith('/') || !key.startsWith(prefix)) {
    throw AppError.forbidden('object key outside tenant scope')
  }
}

export class UploadService {
  constructor(private readonly objects: ObjectStorePort) {}

  async presign(
    auth: AuthContext,
    body: PresignUploadRequest,
  ): Promise<PresignUploadResponse> {
    const kind = body.kind ?? 'image'
    const contentType = normalizeUploadContentType(body.contentType)
    assertUploadMime(kind, contentType, body.contentLength)

    const claimedKey = body.objectKey?.trim()
    const imageSetId = body.imageSetId?.trim()
    const sceneId = body.sceneId?.trim()
    const libraryModelId = body.libraryModelId?.trim()
    const librarySlotId = body.librarySlotId?.trim()
    const libraryGarmentId = body.libraryGarmentId?.trim()
    const librarySceneId = body.librarySceneId?.trim()
    const libraryMediaId = body.libraryMediaId?.trim()
    let key: string
    if (claimedKey) {
      assertTenantObjectKey(auth, claimedKey)
      key = claimedKey
    } else if (imageSetId || sceneId) {
      if (!imageSetId || !sceneId) {
        throw AppError.validation('imageSetId and sceneId required together')
      }
      if (
        imageSetId.includes('/') ||
        imageSetId.includes('..') ||
        sceneId.includes('/') ||
        sceneId.includes('..')
      ) {
        throw AppError.validation('invalid image-set key segment')
      }
      key = `${auth.orgId}/${auth.projectId}/image-sets/${imageSetId}/${sceneId}.${extFor(contentType)}`
      assertTenantObjectKey(auth, key)
    } else if (libraryModelId || librarySlotId) {
      if (!libraryModelId || !librarySlotId) {
        throw AppError.validation(
          'libraryModelId and librarySlotId required together',
        )
      }
      if (
        libraryModelId.includes('/') ||
        libraryModelId.includes('..') ||
        librarySlotId.includes('/') ||
        librarySlotId.includes('..')
      ) {
        throw AppError.validation('invalid library model key segment')
      }
      key = `${auth.orgId}/${auth.projectId}/library/models/${libraryModelId}/${librarySlotId}.${extFor(contentType)}`
      assertTenantObjectKey(auth, key)
    } else if (librarySceneId) {
      if (!libraryMediaId) {
        throw AppError.validation(
          'librarySceneId and libraryMediaId required together',
        )
      }
      if (
        librarySceneId.includes('/') ||
        librarySceneId.includes('..') ||
        libraryMediaId.includes('/') ||
        libraryMediaId.includes('..')
      ) {
        throw AppError.validation('invalid library scene key segment')
      }
      key = `${auth.orgId}/${auth.projectId}/library/scenes/${librarySceneId}/${libraryMediaId}.${extFor(contentType)}`
      assertTenantObjectKey(auth, key)
    } else if (libraryGarmentId || libraryMediaId) {
      if (!libraryGarmentId || !libraryMediaId) {
        throw AppError.validation(
          'libraryGarmentId and libraryMediaId required together',
        )
      }
      if (
        libraryGarmentId.includes('/') ||
        libraryGarmentId.includes('..') ||
        libraryMediaId.includes('/') ||
        libraryMediaId.includes('..')
      ) {
        throw AppError.validation('invalid library garment key segment')
      }
      key = `${auth.orgId}/${auth.projectId}/library/garments/${libraryGarmentId}/${libraryMediaId}.${extFor(contentType)}`
      assertTenantObjectKey(auth, key)
    } else {
      const id = newId('upl')
      key = `${auth.orgId}/${auth.projectId}/assets/${id}.${extFor(contentType)}`
    }
    return this.objects.presignPut({
      key,
      contentType,
      expiresInSec: 600,
    })
  }

  async putProxy(
    auth: AuthContext,
    key: string,
    body: Buffer,
    contentTypeRaw: string,
  ): Promise<{ key: string }> {
    assertTenantObjectKey(auth, key)
    const contentType = normalizeUploadContentType(contentTypeRaw)
    if (body.byteLength > UPLOAD_MAX_BYTES) {
      throw AppError.validation('file too large')
    }
    if (body.byteLength <= 0) {
      throw AppError.validation('file empty')
    }
    await this.objects.put({ key, body, contentType })
    return { key }
  }
}
