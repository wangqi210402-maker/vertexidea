import { z } from 'zod'

const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://vertexidea:vertexidea@127.0.0.1:5432/vertexidea'),
  REDIS_URL: z.string().min(1).default('redis://127.0.0.1:6379'),
  SESSION_SECRET: z
    .string()
    .min(16)
    .default('dev-session-secret-change-me-32chars'),
  SEED_ON_BOOT: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  PROVIDER_MODE: z.enum(['stub']).default('stub'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  S3_ENDPOINT: z.string().default('http://127.0.0.1:9000'),
  /** Browser-reachable endpoint for signed URLs (defaults to S3_ENDPOINT). */
  S3_PUBLIC_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('us-east-1'),
  S3_ACCESS_KEY: z.string().default('minioadmin'),
  S3_SECRET_KEY: z.string().default('minioadmin'),
  S3_BUCKET: z.string().default('vertexidea'),
  S3_FORCE_PATH_STYLE: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  /**
   * Physical key prefix for shared buckets (e.g. shore-storage).
   * DB stores logical keys; put/sign prepend this. Example: `vertexidea/dev`.
   */
  S3_OBJECT_PREFIX: z.string().default(''),
  /**
   * Fail closed when object store is unreachable (also auto for TOS / production).
   */
  S3_REQUIRED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  /** Use in-memory object store (unit tests). */
  S3_MEMORY: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  SIGNED_URL_TTL_SEC: z.coerce.number().int().positive().default(900),
  /**
   * Stable public/CDN base for template thumbs + hover MP4s (no trailing slash).
   * When set, seed writes absolute TOS URLs instead of Vite `/mock/...` paths.
   */
  TEMPLATE_MEDIA_PUBLIC_BASE: z.string().optional(),
})

export type AppConfig = z.infer<typeof envSchema>

export function loadConfig(
  env: NodeJS.ProcessEnv = process.env,
): AppConfig {
  const parsed = envSchema.safeParse(env)
  if (!parsed.success) {
    const msg = parsed.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ')
    throw new Error(`Invalid config: ${msg}`)
  }
  return parsed.data
}
