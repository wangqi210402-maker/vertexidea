import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

export type PresignPutResult = {
  /** Logical key (no S3_OBJECT_PREFIX); store this in DB. */
  key: string
  putUrl: string
  headers: Record<string, string>
}

export type ObjectStorePort = {
  ensureBucket(): Promise<void>
  /** Existence check only — must not create buckets. */
  probe(): Promise<void>
  put(input: {
    key: string
    body: Buffer | Uint8Array
    contentType: string
  }): Promise<{ bucket: string; key: string }>
  getObject(key: string): Promise<{ body: Buffer; contentType?: string }>
  /** True when the logical key exists (HeadObject). */
  exists?(key: string): Promise<boolean>
  getSignedUrl(key: string, expiresInSec?: number): Promise<string>
  /**
   * Same URL for every caller inside one signing window.
   * Used for catalog objects when anonymous GET is unavailable.
   */
  getWindowedSignedUrl?(
    key: string,
    opts: { signingDate: Date; expiresInSec: number; cacheControl: string },
  ): Promise<string>
  presignPut(input: {
    key: string
    contentType: string
    expiresInSec?: number
  }): Promise<PresignPutResult>
  delete?(key: string): Promise<void>
}

export type ObjectStoreConfig = {
  endpoint: string
  region: string
  accessKeyId: string
  secretAccessKey: string
  bucket: string
  /** Public browser-facing endpoint for signed URLs (may differ from internal). */
  publicEndpoint?: string
  forcePathStyle?: boolean
  /** Physical key prefix; DB stores logical keys without it. */
  objectPrefix?: string
  /** When false (shared TOS bucket), only HeadBucket — never CreateBucket. */
  createBucketIfMissing?: boolean
}

function normalizeObjectPrefix(raw: string | undefined): string {
  if (!raw) return ''
  return raw.replace(/^\/+|\/+$/g, '')
}

function physicalKey(prefix: string, logicalKey: string): string {
  if (!prefix) return logicalKey
  if (logicalKey === prefix || logicalKey.startsWith(`${prefix}/`)) {
    return logicalKey
  }
  return `${prefix}/${logicalKey}`
}

/** Custom domain already names the bucket, so signed URLs must not insert it. */
export function isCustomPublicEndpoint(endpoint: string): boolean {
  let host = ''
  try {
    host = new URL(endpoint).hostname.toLowerCase()
  } catch {
    return false
  }
  if (!host || host === 'localhost' || host === '127.0.0.1') return false
  if (
    host.endsWith('.aliyuncs.com') ||
    host.endsWith('.volces.com') ||
    host.endsWith('.amazonaws.com')
  ) {
    return false
  }
  return true
}

function makeS3Client(opts: {
  endpoint: string
  region: string
  accessKeyId: string
  secretAccessKey: string
  forcePathStyle: boolean
  bucketEndpoint?: boolean
}): S3Client {
  return new S3Client({
    region: opts.region,
    endpoint: opts.endpoint,
    forcePathStyle: opts.forcePathStyle,
    bucketEndpoint: opts.bucketEndpoint,
    credentials: {
      accessKeyId: opts.accessKeyId,
      secretAccessKey: opts.secretAccessKey,
    },
    // Avoid CRC32 query params that break browser presigned PUTs (TOS/MinIO).
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  })
}

export class S3ObjectStore implements ObjectStorePort {
  private readonly client: S3Client
  private readonly signClient: S3Client
  /** Bucket argument for presigned URLs. A custom domain is passed as a URL. */
  private readonly signBucket: string
  private readonly keyPrefix: string
  private readonly createBucketIfMissing: boolean
  readonly bucket: string

  constructor(private readonly cfg: ObjectStoreConfig) {
    this.bucket = cfg.bucket
    this.keyPrefix = normalizeObjectPrefix(cfg.objectPrefix)
    this.createBucketIfMissing = cfg.createBucketIfMissing ?? true
    const forcePathStyle = cfg.forcePathStyle ?? true
    const publicEndpoint = cfg.publicEndpoint ?? cfg.endpoint
    const customPublic = isCustomPublicEndpoint(publicEndpoint)
    this.signBucket = customPublic
      ? publicEndpoint.replace(/\/$/, '')
      : cfg.bucket
    const base = {
      region: cfg.region,
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
      forcePathStyle,
    }
    this.client = makeS3Client({
      ...base,
      endpoint: cfg.endpoint,
    })
    this.signClient = makeS3Client({
      ...base,
      endpoint: publicEndpoint,
      forcePathStyle: customPublic ? false : forcePathStyle,
      bucketEndpoint: customPublic,
    })
  }

  private toPhysical(logicalKey: string): string {
    return physicalKey(this.keyPrefix, logicalKey)
  }

  async probe(): Promise<void> {
    await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }))
  }

  async ensureBucket(): Promise<void> {
    try {
      await this.client.send(
        new HeadBucketCommand({ Bucket: this.bucket }),
      )
    } catch (err) {
      if (!this.createBucketIfMissing) {
        throw new Error(
          `S3 bucket "${this.bucket}" not reachable (shared/TOS mode does not create buckets): ${
            err instanceof Error ? err.message : String(err)
          }`,
        )
      }
      await this.client.send(
        new CreateBucketCommand({ Bucket: this.bucket }),
      )
    }
  }

  async put(input: {
    key: string
    body: Buffer | Uint8Array
    contentType: string
  }): Promise<{ bucket: string; key: string }> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: this.toPhysical(input.key),
        Body: input.body,
        ContentType: input.contentType,
      }),
    )
    return { bucket: this.bucket, key: input.key }
  }

  async getObject(
    key: string,
  ): Promise<{ body: Buffer; contentType?: string }> {
    const res = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: this.toPhysical(key),
      }),
    )
    const chunks: Buffer[] = []
    const body = res.Body as AsyncIterable<Uint8Array> | undefined
    if (body) {
      for await (const chunk of body) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
      }
    }
    return {
      body: Buffer.concat(chunks),
      contentType: res.ContentType,
    }
  }

  async exists(key: string): Promise<boolean> {
    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: this.toPhysical(key),
        }),
      )
      return true
    } catch {
      return false
    }
  }

  async getSignedUrl(key: string, expiresInSec = 900): Promise<string> {
    const cmd = new GetObjectCommand({
      Bucket: this.signBucket,
      Key: this.toPhysical(key),
      // Lets the browser HTTP-cache a stable signed URL for its lifetime.
      ResponseCacheControl: `private, max-age=${expiresInSec}`,
    })
    return getSignedUrl(this.signClient, cmd, { expiresIn: expiresInSec })
  }

  async getWindowedSignedUrl(
    key: string,
    opts: { signingDate: Date; expiresInSec: number; cacheControl: string },
  ): Promise<string> {
    const cmd = new GetObjectCommand({
      Bucket: this.signBucket,
      Key: this.toPhysical(key),
      ResponseCacheControl: opts.cacheControl,
    })
    return getSignedUrl(this.signClient, cmd, {
      expiresIn: opts.expiresInSec,
      signingDate: opts.signingDate,
    })
  }

  async delete(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: this.toPhysical(key),
      }),
    )
  }

  async presignPut(input: {
    key: string
    contentType: string
    expiresInSec?: number
  }): Promise<PresignPutResult> {
    const expiresIn = input.expiresInSec ?? 600
    const cmd = new PutObjectCommand({
      Bucket: this.signBucket,
      Key: this.toPhysical(input.key),
      ContentType: input.contentType,
    })
    const putUrl = await getSignedUrl(this.signClient, cmd, { expiresIn })
    return {
      key: input.key,
      putUrl,
      headers: { 'Content-Type': input.contentType },
    }
  }
}

/**
 * In-memory store for unit tests / when MinIO cannot be pulled.
 * Signed URLs are data: URLs so the SPA can still display media.
 */
export class MemoryObjectStore implements ObjectStorePort {
  private readonly objects = new Map<
    string,
    { body: Buffer; contentType: string }
  >()
  readonly bucket: string

  constructor(bucket = 'vertexidea') {
    this.bucket = bucket
  }

  async probe(): Promise<void> {}

  async ensureBucket(): Promise<void> {}

  async put(input: {
    key: string
    body: Buffer | Uint8Array
    contentType: string
  }): Promise<{ bucket: string; key: string }> {
    this.objects.set(input.key, {
      body: Buffer.from(input.body),
      contentType: input.contentType,
    })
    return { bucket: this.bucket, key: input.key }
  }

  async getObject(
    key: string,
  ): Promise<{ body: Buffer; contentType?: string }> {
    const obj = this.objects.get(key)
    if (!obj) throw new Error(`object not found: ${key}`)
    return { body: obj.body, contentType: obj.contentType }
  }

  async exists(key: string): Promise<boolean> {
    return this.objects.has(key)
  }

  async getSignedUrl(key: string, _expiresInSec = 900): Promise<string> {
    const obj = this.objects.get(key)
    if (!obj) throw new Error(`object not found: ${key}`)
    return `data:${obj.contentType};base64,${obj.body.toString('base64')}`
  }

  async getWindowedSignedUrl(
    key: string,
    _opts: { signingDate: Date; expiresInSec: number; cacheControl: string },
  ): Promise<string> {
    return this.getSignedUrl(key)
  }

  async delete(key: string): Promise<void> {
    this.objects.delete(key)
  }

  async presignPut(input: {
    key: string
    contentType: string
    expiresInSec?: number
  }): Promise<PresignPutResult> {
    // No external host — browser must use same-origin PUT fallback.
    return {
      key: input.key,
      putUrl: `/api/v0/uploads/put?key=${encodeURIComponent(input.key)}`,
      headers: { 'Content-Type': input.contentType },
    }
  }
}

/** Minimal 1×1 PNG (valid). */
export const PLACEHOLDER_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

export type ObjectStoreEnv = {
  S3_MEMORY: boolean
  S3_ENDPOINT: string
  S3_PUBLIC_ENDPOINT?: string
  S3_REGION: string
  S3_ACCESS_KEY: string
  S3_SECRET_KEY: string
  S3_BUCKET: string
  S3_FORCE_PATH_STYLE: boolean
  S3_OBJECT_PREFIX?: string
  /** Fail closed on connect errors (OSS / production). */
  S3_REQUIRED?: boolean
  NODE_ENV?: string
}

export function isTosEndpoint(endpoint: string): boolean {
  return /volces\.com/i.test(endpoint)
}

/** Hosted object storage. Never create the bucket, never fall back to memory. */
export function isRemoteObjectEndpoint(endpoint: string): boolean {
  return isTosEndpoint(endpoint) || /aliyuncs\.com/i.test(endpoint)
}

export function createObjectStoreFromEnv(cfg: ObjectStoreEnv): ObjectStorePort {
  if (cfg.S3_MEMORY) {
    return new MemoryObjectStore(cfg.S3_BUCKET)
  }
  const remote = isRemoteObjectEndpoint(cfg.S3_ENDPOINT)
  return new S3ObjectStore({
    endpoint: cfg.S3_ENDPOINT,
    publicEndpoint: cfg.S3_PUBLIC_ENDPOINT ?? cfg.S3_ENDPOINT,
    region: cfg.S3_REGION,
    accessKeyId: cfg.S3_ACCESS_KEY,
    secretAccessKey: cfg.S3_SECRET_KEY,
    bucket: cfg.S3_BUCKET,
    forcePathStyle: cfg.S3_FORCE_PATH_STYLE,
    objectPrefix: cfg.S3_OBJECT_PREFIX,
    // Remote bucket must already exist — never CreateBucket.
    createBucketIfMissing: !remote && !(cfg.S3_REQUIRED ?? false),
  })
}

function failClosed(cfg: ObjectStoreEnv): boolean {
  if (cfg.S3_REQUIRED) return true
  if (cfg.NODE_ENV === 'production') return true
  return isRemoteObjectEndpoint(cfg.S3_ENDPOINT)
}

/** Prefer S3; on connect failure in non-TOS local dev, fall back to memory. */
export async function createObjectStoreReady(
  cfg: ObjectStoreEnv & { NODE_ENV: string },
): Promise<ObjectStorePort> {
  if (cfg.S3_MEMORY) {
    const mem = new MemoryObjectStore(cfg.S3_BUCKET)
    await mem.ensureBucket()
    return mem
  }
  const s3 = createObjectStoreFromEnv(cfg)
  try {
    await s3.ensureBucket()
    return s3
  } catch (err) {
    if (failClosed(cfg)) throw err
    console.warn(
      '[object-store] S3/MinIO unavailable — using MemoryObjectStore for local media',
      err instanceof Error ? err.message : err,
    )
    const mem = new MemoryObjectStore(cfg.S3_BUCKET)
    await mem.ensureBucket()
    return mem
  }
}
