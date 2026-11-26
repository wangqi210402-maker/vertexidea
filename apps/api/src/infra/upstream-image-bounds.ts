import sharp from 'sharp'
import {
  assertSeedance25ReferenceImageSize,
  SEEDANCE25_REF_IMAGE_MAX_EDGE,
  seedance25ReferenceImageNeedsDownscale,
} from '@vertexidea/shared'
import type { InboundClient } from '../modules/channels/egress/inbound.js'
import type { ObjectStorePort } from './object-store.js'

const UPSTREAM_URL_TTL_SEC = 7200
const JPEG_QUALITY = 90

export type ClampUpstreamImageInput = {
  url: string
  /** 1-based prompt slot, e.g. `@图片2`. */
  label: string
  objectKey?: string | null
  /** Destination key when a downscale write is needed. */
  outputKey: string
  objects: ObjectStorePort
  inbound?: InboundClient
  maxEdge?: number
  minEdge?: number
}

export type ClampUpstreamImageResult = {
  url: string
  resized: boolean
  width: number
  height: number
}

async function loadImageBody(input: {
  url: string
  objectKey?: string | null
  objects: ObjectStorePort
  inbound?: InboundClient
}): Promise<Buffer> {
  const key = input.objectKey?.trim()
  if (key) {
    const obj = await input.objects.getObject(key)
    return obj.body
  }
  const own = input.objects.ownObjectKey?.(input.url)?.trim()
  if (own) {
    const obj = await input.objects.getObject(own)
    return obj.body
  }
  if (!input.inbound) {
    throw new Error(`无法读取参考图 ${input.url.slice(0, 80)}`)
  }
  const { body } = await input.inbound.download(input.url, { fallback: 'image' })
  return body
}

/**
 * Ensure a still fits Seedance (or similar) edge bounds.
 * Oversized → proportional (等比) downscale only — no crop, no stretch —
 * then rewrite to `outputKey`. Undersized → throw. `asset://` untouched.
 */
export async function clampUpstreamReferenceImage(
  input: ClampUpstreamImageInput,
): Promise<ClampUpstreamImageResult> {
  const url = input.url.trim()
  if (!url) throw new Error(`缺少参考图 ${input.label}`)
  if (url.startsWith('asset://')) {
    return { url, resized: false, width: 0, height: 0 }
  }

  const maxEdge = input.maxEdge ?? SEEDANCE25_REF_IMAGE_MAX_EDGE
  const body = await loadImageBody({
    url,
    objectKey: input.objectKey,
    objects: input.objects,
    inbound: input.inbound,
  })

  const rotated = sharp(body).rotate()
  const meta = await rotated.metadata()
  const width = meta.width ?? 0
  const height = meta.height ?? 0
  if (width < 1 || height < 1) {
    throw new Error(`参考图 ${input.label} 无法读取尺寸`)
  }

  assertSeedance25ReferenceImageSize({
    width,
    height,
    label: input.label,
    minEdge: input.minEdge,
    maxEdge,
  })

  if (!seedance25ReferenceImageNeedsDownscale(width, height, maxEdge)) {
    return { url, resized: false, width, height }
  }

  // fit:'inside' keeps aspect ratio; both edges ≤ maxEdge, no padding/crop.
  const out = await rotated
    .resize({
      width: maxEdge,
      height: maxEdge,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .jpeg({ quality: JPEG_QUALITY, mozjpeg: true })
    .toBuffer({ resolveWithObject: true })

  const outW = out.info.width
  const outH = out.info.height
  assertSeedance25ReferenceImageSize({
    width: outW,
    height: outH,
    label: input.label,
    minEdge: input.minEdge,
    maxEdge,
  })

  await input.objects.put({
    key: input.outputKey,
    body: out.data,
    contentType: 'image/jpeg',
  })
  const signed = await input.objects.getSignedUrl(
    input.outputKey,
    UPSTREAM_URL_TTL_SEC,
  )
  return { url: signed, resized: true, width: outW, height: outH }
}
