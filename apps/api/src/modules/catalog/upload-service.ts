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
    throw AppError.validation('文件过大')
  }
  if (contentLength != null && contentLength <= 0) {
    throw AppError.validation('文件为空')
  }
  if (kind === 'video') {
    if (!VIDEO_TYPES.has(contentType) && !IMAGE_TYPES.has(contentType)) {
      throw AppError.validation('不支持的视频/图片格式')
    }
    return
  }
  if (kind === 'image' || kind === 'other') {
    if (!IMAGE_TYPES.has(contentType)) {
      throw AppError.validation('不支持的图片格式')
    }
    return
  }
  // file / other: allow images + generic octet later
  if (!IMAGE_TYPES.has(contentType) && contentType !== 'application/octet-stream') {
    throw AppError.validation('不支持的文件格式')
  }
}

export function assertTenantObjectKey(
  auth: AuthContext,
  key: string,
): void {
  const prefix = `${auth.orgId}/${auth.projectId}/`
  if (!key || key.includes('..') || key.startsWith('/') || !key.startsWith(prefix)) {
    throw AppError.forbidden('对象键超出租户范围')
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
        throw AppError.validation('imageSetId 与 sceneId 须同时提供')
      }
      if (
        imageSetId.includes('/') ||
        imageSetId.includes('..') ||
        sceneId.includes('/') ||
        sceneId.includes('..')
      ) {
        throw AppError.validation('套图键段无效')
      }
      key = `${auth.orgId}/${auth.projectId}/image-sets/${imageSetId}/${sceneId}.${extFor(contentType)}`
      assertTenantObjectKey(auth, key)
    } else if (libraryModelId || librarySlotId) {
      if (!libraryModelId || !librarySlotId) {
        throw AppError.validation(
          'libraryModelId 与 librarySlotId 须同时提供',
        )
      }
      if (
        libraryModelId.includes('/') ||
        libraryModelId.includes('..') ||
        librarySlotId.includes('/') ||
        librarySlotId.includes('..')
      ) {
        throw AppError.validation('资料库模特键段无效')
      }
      key = `${auth.orgId}/${auth.projectId}/library/models/${libraryModelId}/${librarySlotId}.${extFor(contentType)}`
      assertTenantObjectKey(auth, key)
    } else if (librarySceneId) {
      if (!libraryMediaId) {
        throw AppError.validation(
          'librarySceneId 与 libraryMediaId 须同时提供',
        )
      }
      if (
        librarySceneId.includes('/') ||
        librarySceneId.includes('..') ||
        libraryMediaId.includes('/') ||
        libraryMediaId.includes('..')
      ) {
        throw AppError.validation('资料库场景键段无效')
      }
      key = `${auth.orgId}/${auth.projectId}/library/scenes/${librarySceneId}/${libraryMediaId}.${extFor(contentType)}`
      assertTenantObjectKey(auth, key)
    } else if (libraryGarmentId || libraryMediaId) {
      if (!libraryGarmentId || !libraryMediaId) {
        throw AppError.validation(
          'libraryGarmentId 与 libraryMediaId 须同时提供',
        )
      }
      if (
        libraryGarmentId.includes('/') ||
        libraryGarmentId.includes('..') ||
        libraryMediaId.includes('/') ||
        libraryMediaId.includes('..')
      ) {
        throw AppError.validation('资料库服装键段无效')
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
      throw AppError.validation('文件过大')
    }
    if (body.byteLength <= 0) {
      throw AppError.validation('文件为空')
    }
    await this.objects.put({ key, body, contentType })
    return { key }
  }
}
