/**
 * Merge Vertexidea web Origins into the S3/TOS bucket CORS config so the
 * browser can fetch signed GET URLs (catalog download / zip) without
 * proxying bytes through apps/api.
 *
 * Shared shore buckets: merges into existing rules — does not wipe shore origins.
 *
 * Usage (repo root, TOS env loaded):
 *   pnpm --filter @vertexidea/api ensure:tos-cors
 *
 * Optional env:
 *   S3_CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,https://app.example.com
 */
import {
  GetBucketCorsCommand,
  PutBucketCorsCommand,
  S3Client,
} from '@aws-sdk/client-s3'

function requireEnv(name) {
  const v = process.env[name]
  if (!v) throw new Error(`Missing env ${name}`)
  return v
}

const DEFAULT_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5174',
  'https://ddideo.com',
  'https://replica.ddideo.com',
]

function parseOrigins() {
  const raw = process.env.S3_CORS_ORIGINS?.trim()
  if (!raw) return [...DEFAULT_ORIGINS]
  return [
    ...new Set(
      raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ]
}

function ruleKey(rule) {
  const origins = [...(rule.AllowedOrigins ?? [])].sort().join('|')
  const methods = [...(rule.AllowedMethods ?? [])].sort().join('|')
  return `${origins}::${methods}`
}

async function main() {
  const endpoint = requireEnv('S3_ENDPOINT')
  const region = process.env.S3_REGION || 'cn-beijing'
  const bucket = requireEnv('S3_BUCKET')
  const accessKeyId = requireEnv('S3_ACCESS_KEY')
  const secretAccessKey = requireEnv('S3_SECRET_KEY')
  const forcePathStyle = (process.env.S3_FORCE_PATH_STYLE ?? 'false') === 'true'
  const wantOrigins = parseOrigins()

  const client = new S3Client({
    region,
    endpoint,
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  })

  let existing = []
  try {
    const got = await client.send(new GetBucketCorsCommand({ Bucket: bucket }))
    existing = got.CORSRules ?? []
  } catch (err) {
    const code = err?.name || err?.Code || ''
    if (code !== 'NoSuchCORSConfiguration' && code !== 'NoSuchCORSConfigurationError') {
      // TOS sometimes returns 404 without a stable name — treat empty as ok.
      const status = err?.$metadata?.httpStatusCode
      if (status && status !== 404) throw err
    }
  }

  const vertexRule = {
    AllowedOrigins: wantOrigins,
    AllowedMethods: ['GET', 'HEAD', 'PUT'],
    AllowedHeaders: ['*'],
    ExposeHeaders: [
      'ETag',
      'Content-Length',
      'Content-Type',
      'Content-Disposition',
      'Accept-Ranges',
      'Content-Range',
    ],
    MaxAgeSeconds: 3600,
  }

  const byKey = new Map()
  for (const rule of existing) {
    byKey.set(ruleKey(rule), rule)
  }

  // Merge Vertexidea origins into any existing rule that already allows GET,
  // otherwise append a dedicated rule.
  let mergedInto = false
  for (const [key, rule] of byKey) {
    const methods = new Set(rule.AllowedMethods ?? [])
    if (!methods.has('GET')) continue
    const origins = new Set(rule.AllowedOrigins ?? [])
    let changed = false
    for (const o of wantOrigins) {
      if (!origins.has(o)) {
        origins.add(o)
        changed = true
      }
    }
    if (changed) {
      byKey.delete(key)
      const next = {
        ...rule,
        AllowedOrigins: [...origins],
        AllowedMethods: [...new Set([...(rule.AllowedMethods ?? []), 'GET', 'HEAD', 'PUT'])],
        AllowedHeaders:
          rule.AllowedHeaders?.length ? rule.AllowedHeaders : ['*'],
        ExposeHeaders: [
          ...new Set([
            ...(rule.ExposeHeaders ?? []),
            ...vertexRule.ExposeHeaders,
          ]),
        ],
        MaxAgeSeconds: rule.MaxAgeSeconds ?? 3600,
      }
      byKey.set(ruleKey(next), next)
      mergedInto = true
    } else {
      mergedInto = true
    }
  }
  if (!mergedInto) {
    byKey.set(ruleKey(vertexRule), vertexRule)
  }

  const CORSRules = [...byKey.values()]
  await client.send(
    new PutBucketCorsCommand({
      Bucket: bucket,
      CORSConfiguration: { CORSRules },
    }),
  )

  console.log(
    JSON.stringify(
      {
        bucket,
        endpoint,
        origins: wantOrigins,
        ruleCount: CORSRules.length,
        mergedIntoExistingGetRule: mergedInto,
        ok: true,
      },
      null,
      2,
    ),
  )
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
