import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

export type ObjectStorePort = {
  ensureBucket(): Promise<void>
  put(input: {
    key: string
    body: Buffer | Uint8Array
    contentType: string
  }): Promise<{ bucket: string; key: string }>
  getSignedUrl(key: string, expiresInSec?: number): Promise<string>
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
}

export class S3ObjectStore implements ObjectStorePort {
  private readonly client: S3Client
  private readonly signClient: S3Client
  readonly bucket: string

  constructor(private readonly cfg: ObjectStoreConfig) {
    this.bucket = cfg.bucket
    const base = {
      region: cfg.region,
      credentials: {
        accessKeyId: cfg.accessKeyId,
        secretAccessKey: cfg.secretAccessKey,
      },
      forcePathStyle: cfg.forcePathStyle ?? true,
    }
    this.client = new S3Client({
      ...base,
      endpoint: cfg.endpoint,
    })
    this.signClient = new S3Client({
      ...base,
      endpoint: cfg.publicEndpoint ?? cfg.endpoint,
    })
  }

  async ensureBucket(): Promise<void> {
    try {
      await this.client.send(
        new HeadBucketCommand({ Bucket: this.bucket }),
      )
    } catch {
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
        Key: input.key,
        Body: input.body,
        ContentType: input.contentType,
      }),
    )
    return { bucket: this.bucket, key: input.key }
  }

  async getSignedUrl(key: string, expiresInSec = 900): Promise<string> {
    const cmd = new GetObjectCommand({ Bucket: this.bucket, Key: key })
    return getSignedUrl(this.signClient, cmd, { expiresIn: expiresInSec })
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

  async getSignedUrl(key: string, _expiresInSec = 900): Promise<string> {
    const obj = this.objects.get(key)
    if (!obj) throw new Error(`object not found: ${key}`)
    return `data:${obj.contentType};base64,${obj.body.toString('base64')}`
  }
}

/** Minimal 1×1 PNG (valid). */
export const PLACEHOLDER_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

export function createObjectStoreFromEnv(cfg: {
  S3_MEMORY: boolean
  S3_ENDPOINT: string
  S3_PUBLIC_ENDPOINT?: string
  S3_REGION: string
  S3_ACCESS_KEY: string
  S3_SECRET_KEY: string
  S3_BUCKET: string
  S3_FORCE_PATH_STYLE: boolean
  NODE_ENV?: string
}): ObjectStorePort {
  if (cfg.S3_MEMORY) {
    return new MemoryObjectStore(cfg.S3_BUCKET)
  }
  return new S3ObjectStore({
    endpoint: cfg.S3_ENDPOINT,
    publicEndpoint: cfg.S3_PUBLIC_ENDPOINT ?? cfg.S3_ENDPOINT,
    region: cfg.S3_REGION,
    accessKeyId: cfg.S3_ACCESS_KEY,
    secretAccessKey: cfg.S3_SECRET_KEY,
    bucket: cfg.S3_BUCKET,
    forcePathStyle: cfg.S3_FORCE_PATH_STYLE,
  })
}

/** Prefer S3; on connect failure in non-production, fall back to memory. */
export async function createObjectStoreReady(cfg: {
  S3_MEMORY: boolean
  S3_ENDPOINT: string
  S3_PUBLIC_ENDPOINT?: string
  S3_REGION: string
  S3_ACCESS_KEY: string
  S3_SECRET_KEY: string
  S3_BUCKET: string
  S3_FORCE_PATH_STYLE: boolean
  NODE_ENV: string
}): Promise<ObjectStorePort> {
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
    if (cfg.NODE_ENV === 'production') throw err
    console.warn(
      '[object-store] S3/MinIO unavailable — using MemoryObjectStore for local media',
      err instanceof Error ? err.message : err,
    )
    const mem = new MemoryObjectStore(cfg.S3_BUCKET)
    await mem.ensureBucket()
    return mem
  }
}
