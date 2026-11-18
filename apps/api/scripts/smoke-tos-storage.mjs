/**
 * Smoke: put → getSignedUrl → HTTP GET against configured S3/TOS.
 *
 * Usage (from repo root, with TOS env):
 *   node --env-file=deploy/.env apps/api/scripts/smoke-tos-storage.mjs
 * or:
 *   pnpm --filter @vertexidea/api smoke:tos
 */
import {
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

function requireEnv(name) {
  const v = process.env[name]
  if (!v) throw new Error(`Missing env ${name}`)
  return v
}

function normalizePrefix(raw) {
  if (!raw) return ''
  return String(raw).replace(/^\/+|\/+$/g, '')
}

function physicalKey(prefix, logical) {
  if (!prefix) return logical
  if (logical === prefix || logical.startsWith(`${prefix}/`)) return logical
  return `${prefix}/${logical}`
}

async function main() {
  const endpoint = requireEnv('S3_ENDPOINT')
  const publicEndpoint = process.env.S3_PUBLIC_ENDPOINT || endpoint
  const region = process.env.S3_REGION || 'cn-beijing'
  const bucket = requireEnv('S3_BUCKET')
  const accessKeyId = requireEnv('S3_ACCESS_KEY')
  const secretAccessKey = requireEnv('S3_SECRET_KEY')
  const forcePathStyle = (process.env.S3_FORCE_PATH_STYLE ?? 'false') === 'true'
  const prefix = normalizePrefix(process.env.S3_OBJECT_PREFIX)

  const base = {
    region,
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  }
  const publicHost = new URL(publicEndpoint).hostname.toLowerCase()
  const customPublic =
    publicHost !== 'localhost' &&
    publicHost !== '127.0.0.1' &&
    !publicHost.endsWith('.aliyuncs.com') &&
    !publicHost.endsWith('.volces.com') &&
    !publicHost.endsWith('.amazonaws.com')
  const write = new S3Client({ ...base, endpoint })
  const sign = new S3Client({
    ...base,
    endpoint: publicEndpoint,
    forcePathStyle: customPublic ? false : forcePathStyle,
    bucketEndpoint: customPublic,
  })

  await write.send(new HeadBucketCommand({ Bucket: bucket }))

  const logical = `vertexidea-tos-smoke/${Date.now()}.txt`
  const key = physicalKey(prefix, logical)
  const body = Buffer.from('tos-ok')
  await write.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: 'text/plain',
    }),
  )

  const got = await write.send(
    new GetObjectCommand({ Bucket: bucket, Key: key }),
  )
  const chunks = []
  for await (const c of got.Body) {
    chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c))
  }
  const text = Buffer.concat(chunks).toString('utf8')

  const url = await getSignedUrl(
    sign,
    new GetObjectCommand({
      Bucket: customPublic ? publicEndpoint.replace(/\/$/, '') : bucket,
      Key: key,
    }),
    { expiresIn: 120 },
  )
  const res = await fetch(url)
  const fetched = await res.text()

  const host = new URL(url).host
  const prefixOk =
    !prefix ||
    url.includes(encodeURIComponent(prefix).replace(/%2F/gi, '%2F')) ||
    url.includes(prefix)

  console.log(
    JSON.stringify(
      {
        put_get_ok: text === 'tos-ok',
        signed_get_ok: res.ok && fetched === 'tos-ok',
        host,
        prefix,
        logical,
        physical: key,
        prefix_in_url: prefixOk,
      },
      null,
      2,
    ),
  )

  if (text !== 'tos-ok' || !res.ok || fetched !== 'tos-ok') {
    process.exit(1)
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
