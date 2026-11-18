import { z } from 'zod'
import { relayUrlAllowed } from '../modules/mail/relay-contract.js'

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
   * DB stores logical keys; put/sign prepend this. Leave empty so dev and prod share one key space.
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
  /**
   * `true` only after anonymous GET on the catalog prefix succeeds.
   * Unset and `false` keep the 7-day windowed signature. A public base
   * alone must not drop the signature.
   */
  CATALOG_MEDIA_PUBLIC: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  /**
   * direct: this process connects to SMTP (local and the Hong Kong test server).
   * relay: hand the message to MAIL_RELAY_URL.
   */
  MAIL_DELIVER: z.enum(['direct', 'relay']).default('direct'),
  MAIL_RELAY_URL: z.string().optional(),
  MAIL_RELAY_TOKEN: z.string().optional(),
  /** Shared by 重庆顶点 Dysms and the temporary SMS-auth channel. */
  ALIBABA_CLOUD_ACCESS_KEY_ID: z.string().optional(),
  ALIBABA_CLOUD_ACCESS_KEY_SECRET: z.string().optional(),
  ALIBABA_CLOUD_REGION_ID: z.string().default('cn-hangzhou'),
  /**
   * BullMQ worker slots for submit/poll (wait-heavy). Not a per-tenant cap.
   */
  WORKER_CONCURRENCY: z.coerce.number().int().positive().default(24),
  /**
   * Parallel download / thumb / object-put after upstream success.
   * Smaller than WORKER_CONCURRENCY so media waits on the NIC in a short queue.
   */
  MEDIA_INGEST_CONCURRENCY: z.coerce.number().int().positive().default(4),
  /** Public origin for Alipay / WeChat callbacks, no trailing slash. */
  PAY_NOTIFY_BASE: z.string().optional(),
  ALIPAY_APP_ID: z.string().optional(),
  ALIPAY_PRIVATE_KEY: z.string().optional(),
  ALIPAY_PUBLIC_KEY: z.string().optional(),
  ALIPAY_GATEWAY: z.string().optional(),
  WECHAT_APP_ID: z.string().optional(),
  WECHAT_MCH_ID: z.string().optional(),
  WECHAT_MCH_SERIAL: z.string().optional(),
  WECHAT_PRIVATE_KEY: z.string().optional(),
  WECHAT_PLATFORM_SERIAL: z.string().optional(),
  WECHAT_PLATFORM_CERT: z.string().optional(),
  WECHAT_API_V3_KEY: z.string().optional(),
  WECHAT_API_BASE: z.string().optional(),
}).superRefine((val, ctx) => {
  if (val.MAIL_DELIVER === 'relay') {
    if (!val.MAIL_RELAY_URL?.trim()) {
      ctx.addIssue({
        code: 'custom',
        path: ['MAIL_RELAY_URL'],
        message: 'required when MAIL_DELIVER=relay',
      })
    } else if (!relayUrlAllowed(val.MAIL_RELAY_URL)) {
      ctx.addIssue({
        code: 'custom',
        path: ['MAIL_RELAY_URL'],
        message: 'must be https, or http on localhost',
      })
    }
    if (!val.MAIL_RELAY_TOKEN || val.MAIL_RELAY_TOKEN.length < 16) {
      ctx.addIssue({
        code: 'custom',
        path: ['MAIL_RELAY_TOKEN'],
        message: 'required and at least 16 characters when MAIL_DELIVER=relay',
      })
    }
  }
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
