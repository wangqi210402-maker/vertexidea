/**
 * Upload local aicgy video template pack to shared TOS (direct — no HTTP proxy).
 *
 * Source: assets/aicgy-templates/video (recursive V*.mp4 + paired V*.thumb.webp)
 * Logical keys (flat, no Chinese path segments):
 *   templates/video/V00x.mp4
 *   templates/video/V00x.webp
 *   templates/video/manifest.json
 *
 * Usage (repo root):
 *   pnpm upload:video-templates-tos
 *   node --env-file=deploy/.env apps/api/scripts/upload-video-templates-to-tos.mjs
 *
 * Env: S3_* (same as image upload), AICGY_SKIP_EXISTING=1, AICGY_CONCURRENCY=8
 */
import {
  createReadStream,
  existsSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'

for (const k of [
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'ALL_PROXY',
  'http_proxy',
  'https_proxy',
  'all_proxy',
  'NO_PROXY',
  'no_proxy',
]) {
  delete process.env[k]
}

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '../../..')
const packRoot = path.join(root, 'assets', 'aicgy-templates', 'video')

const SKIP_EXISTING = process.env.AICGY_SKIP_EXISTING !== '0'
const CONCURRENCY = Math.max(
  1,
  Math.min(32, Number(process.env.AICGY_CONCURRENCY || 8) || 8),
)
const CACHE_CONTROL = 'public, max-age=31536000, immutable'

async function runPool(items, limit, worker) {
  if (items.length === 0) return
  let next = 0
  const runners = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (true) {
        const i = next++
        if (i >= items.length) return
        await worker(items[i], i)
      }
    },
  )
  await Promise.all(runners)
}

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

function contentTypeFor(file) {
  if (file.endsWith('.webp')) return 'image/webp'
  if (file.endsWith('.mp4')) return 'video/mp4'
  if (file.endsWith('.json')) return 'application/json'
  return 'application/octet-stream'
}

/** Recursively collect V*.mp4 + paired thumb files. */
function collectClips(dir) {
  /** @type {Map<string, { id: string, mp4: string | null, thumb: string | null }>} */
  const byId = new Map()

  function walk(current) {
    let entries
    try {
      entries = readdirSync(current, { withFileTypes: true })
    } catch {
      return
    }
    for (const ent of entries) {
      const abs = path.join(current, ent.name)
      if (ent.isDirectory()) {
        walk(abs)
        continue
      }
      if (!ent.isFile()) continue
      const mMp4 = /^V(\d+)\.mp4$/i.exec(ent.name)
      if (mMp4) {
        const id = `V${mMp4[1].padStart(3, '0')}`
        const row = byId.get(id) ?? { id, mp4: null, thumb: null }
        row.mp4 = abs
        byId.set(id, row)
        continue
      }
      const mThumb = /^V(\d+)\.thumb\.webp$/i.exec(ent.name)
      if (mThumb) {
        const id = `V${mThumb[1].padStart(3, '0')}`
        const row = byId.get(id) ?? { id, mp4: null, thumb: null }
        row.thumb = abs
        byId.set(id, row)
      }
    }
  }

  walk(dir)
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id))
}

function suggestPublicBase(bucket, prefix, forcePathStyle, publicEndpoint) {
  const host = (publicEndpoint || '').replace(/\/+$/, '')
  const pfx = prefix ? `/${prefix}` : ''
  if (!host) return ''
  let hostname = ''
  try {
    hostname = new URL(host).hostname.toLowerCase()
  } catch {
    hostname = ''
  }
  const sharedCustomDomain =
    hostname &&
    hostname !== 'localhost' &&
    hostname !== '127.0.0.1' &&
    !hostname.endsWith('.aliyuncs.com') &&
    !hostname.endsWith('.volces.com')
  // Dev and prod share one public host. Do not insert the bucket name.
  if (sharedCustomDomain) return `${host}${pfx}`
  if (forcePathStyle) {
    return `${host}/${bucket}${pfx}`
  }
  try {
    const u = new URL(host)
    return `${u.protocol}//${bucket}.${u.host}${pfx}`
  } catch {
    return `${host}/${bucket}${pfx}`
  }
}

async function main() {
  if (!existsSync(packRoot)) {
    throw new Error(
      `Missing ${packRoot} — run: node scripts/download-aicgy-templates.mjs (AICGY_ONLY=video)`,
    )
  }

  const clips = collectClips(packRoot)
  const withMp4 = clips.filter((c) => c.mp4)
  if (withMp4.length === 0) {
    throw new Error(`No V*.mp4 under ${packRoot}`)
  }

  const endpoint = requireEnv('S3_ENDPOINT')
  const region = process.env.S3_REGION || 'cn-beijing'
  const bucket = requireEnv('S3_BUCKET')
  const accessKeyId = requireEnv('S3_ACCESS_KEY')
  const secretAccessKey = requireEnv('S3_SECRET_KEY')
  const forcePathStyle = (process.env.S3_FORCE_PATH_STYLE ?? 'false') === 'true'
  const prefix = normalizePrefix(process.env.S3_OBJECT_PREFIX)
  const publicEndpoint = process.env.S3_PUBLIC_ENDPOINT || endpoint

  console.log(
    JSON.stringify({
      mode: 'direct-no-proxy',
      endpoint,
      bucket,
      prefix,
      skipExisting: SKIP_EXISTING,
      concurrency: CONCURRENCY,
      clips: withMp4.length,
      thumbs: clips.filter((c) => c.thumb).length,
    }),
  )

  const client = new S3Client({
    region,
    endpoint,
    forcePathStyle,
    credentials: { accessKeyId, secretAccessKey },
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  })

  async function exists(key) {
    try {
      await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }))
      return true
    } catch {
      return false
    }
  }

  let publicAclOk = true

  function isAclRejected(err) {
    const name =
      err && typeof err === 'object' && 'name' in err ? String(err.name) : ''
    const msg = err instanceof Error ? err.message : String(err)
    return /AccessControlListNotSupported|InvalidArgument|NotImplemented|AccessDenied|ACL|public-read|canned/i.test(
      `${name} ${msg}`,
    )
  }

  async function sendPut(build) {
    if (!publicAclOk) {
      await client.send(build(false))
      return
    }
    try {
      await client.send(build(true))
    } catch (err) {
      if (!isAclRejected(err)) throw err
      await client.send(build(false))
      publicAclOk = false
      console.warn(
        'public-read ACL refused; video templates stay private and are served with signed URLs',
      )
    }
  }

  async function putFile(logicalKey, absPath) {
    const Key = physicalKey(prefix, logicalKey)
    if (SKIP_EXISTING && (await exists(Key))) {
      return { key: logicalKey, skipped: true }
    }
    await sendPut(
      (withAcl) =>
        new PutObjectCommand({
          Bucket: bucket,
          Key,
          Body: createReadStream(absPath),
          ContentType: contentTypeFor(absPath),
          ContentLength: statSync(absPath).size,
          CacheControl: CACHE_CONTROL,
          ContentDisposition: 'inline',
          ...(withAcl ? { ACL: 'public-read' } : {}),
        }),
    )
    return { key: logicalKey, skipped: false }
  }

  async function putJson(logicalKey, obj) {
    const Key = physicalKey(prefix, logicalKey)
    const Body = Buffer.from(JSON.stringify(obj, null, 2), 'utf8')
    await sendPut(
      (withAcl) =>
        new PutObjectCommand({
          Bucket: bucket,
          Key,
          Body,
          ContentType: 'application/json',
          CacheControl: CACHE_CONTROL,
          ContentDisposition: 'inline',
          ...(withAcl ? { ACL: 'public-read' } : {}),
        }),
    )
    return logicalKey
  }

  /** @type {Array<{ logical: string, absPath: string }>} */
  const jobs = []
  const manifestItems = []

  for (const clip of withMp4) {
    const mp4Logical = `templates/video/${clip.id}.mp4`
    jobs.push({ logical: mp4Logical, absPath: clip.mp4 })
    let thumbLogical = null
    if (clip.thumb) {
      thumbLogical = `templates/video/${clip.id}.webp`
      jobs.push({ logical: thumbLogical, absPath: clip.thumb })
    }
    manifestItems.push({
      id: clip.id,
      mp4Key: mp4Logical,
      thumbKey: thumbLogical,
    })
  }

  const manifest = {
    version: 1,
    source: 'assets/aicgy-templates/video',
    count: manifestItems.length,
    items: manifestItems,
  }

  const localManifestPath = path.join(packRoot, 'tos-manifest.json')
  writeFileSync(localManifestPath, JSON.stringify(manifest, null, 2))
  console.log(`local_manifest ${localManifestPath}`)

  await putJson('templates/video/manifest.json', manifest)
  console.log('manifest_ready templates/video/manifest.json')

  let uploaded = 1
  let skipped = 0
  let failed = 0
  let reported = 0

  console.log(`upload_jobs=${jobs.length} concurrency=${CONCURRENCY}`)

  await runPool(jobs, CONCURRENCY, async (job) => {
    try {
      const r = await putFile(job.logical, job.absPath)
      if (r.skipped) skipped += 1
      else uploaded += 1
    } catch (err) {
      failed += 1
      console.warn(
        `fail ${job.logical}:`,
        err instanceof Error ? err.message : err,
      )
    }
    const done = uploaded + skipped
    if (done - reported >= 20) {
      reported = done
      console.log(
        `progress uploaded=${uploaded} skipped=${skipped} failed=${failed}`,
      )
    }
  })

  const suggestedBase = suggestPublicBase(
    bucket,
    prefix,
    forcePathStyle,
    publicEndpoint,
  )
  const sampleId = withMp4[0]?.id ?? 'V001'

  console.log(
    JSON.stringify(
      {
        ok: failed === 0,
        clips: withMp4.length,
        uploaded,
        skipped,
        failed,
        manifestKey: 'templates/video/manifest.json',
        suggestedTEMPLATE_MEDIA_PUBLIC_BASE: suggestedBase,
        samplePreviewUrl: suggestedBase
          ? `${suggestedBase}/templates/video/${sampleId}.mp4`
          : null,
      },
      null,
      2,
    ),
  )
  if (failed > 0) process.exit(1)
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
