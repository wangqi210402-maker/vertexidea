export type AssetKind = 'image' | 'video' | 'file' | 'other'

export type Asset = {
  id: string
  name: string
  kind: AssetKind
  mimeType: string
  /** Byte size; server-validated. */
  sizeBytes: number
  url: string
  /** Tenant-scoped object key for zip / exports download (no credentials). */
  objectKey?: string | null
  /** Product SKU for group view; null when unlinked. */
  sku?: string | null
  width?: number | null
  height?: number | null
  durationMs?: number | null
  tags: string[]
  createdAt: string
  updatedAt: string
}

export type AssetSort = 'new' | 'old' | 'big' | 'small'

export type CreateAssetRequest = {
  name: string
  kind: AssetKind
  mimeType: string
  sizeBytes: number
  /**
   * Optional legacy/data-URL body. Prefer direct TOS upload:
   * presign → PUT → pass `objectKey` (leave url empty).
   */
  url?: string
  /**
   * Logical object key already written via presigned PUT
   * (`{orgId}/{projectId}/assets/...`). When set, API skips byte ingest.
   */
  objectKey?: string
  sku?: string | null
  width?: number | null
  height?: number | null
  durationMs?: number | null
  tags?: string[]
}

/** Browser → API: mint a short-lived TOS/S3 PUT URL (bytes never transit API). */
export type PresignUploadRequest = {
  kind: AssetKind
  contentType: string
  contentLength?: number
  fileName?: string
  /**
   * When both set, key is `{org}/{project}/image-sets/{imageSetId}/{sceneId}.{ext}`
   * (must pass assertTenantObjectKey; scene registered via POST /image-sets/:id/scenes).
   */
  imageSetId?: string
  sceneId?: string
}

export type PresignUploadResponse = {
  key: string
  putUrl: string
  headers: Record<string, string>
}
