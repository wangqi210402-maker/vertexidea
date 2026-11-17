/**
 * Upload local aicgy template pack to shared TOS (direct â€?no HTTP proxy).
 *
 * Usage (repo root):
 *   node --env-file=deploy/.env scripts/upload-aicgy-templates-to-tos.mjs
 *   AICGY_UPLOAD_ONLY=thumbs|all  AICGY_SKIP_EXISTING=1  AICGY_STAMP_HEADERS=1
 *
 * Objects under aicgy/image/ are written with a year-long public cache,
 * Content-Disposition inline, and public-read. Existing objects get that
 * metadata once (CopyObject). AICGY_STAMP_HEADERS=1 repeats the stamp.
 * If the bucket refuses the ACL, the upload continues private and the API
 * must set CATALOG_MEDIA_PUBLIC=false.
 */
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  CopyObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'

// Force direct egress â€?never use local proxy ports (7890/7897/etc).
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
const packRoot = path.join(root, 'assets', 'aicgy-templates', 'image')

const ONLY = (process.env.AICGY_UPLOAD_ONLY || 'all').toLowerCase()
const SKIP_EXISTING = process.env.AICGY_SKIP_EXISTING !== '0'
/** Restamp Cache-Control / inline / public-read even when those headers already match. */
const STAMP_HEADERS = process.env.AICGY_STAMP_HEADERS === '1'
const CACHE_CONTROL = 'public, max-age=31536000, immutable'
const CONTENT_DISPOSITION = 'inline'
const CONCURRENCY = Math.max(
  1,
  Math.min(64, Number(process.env.AICGY_CONCURRENCY || 12) || 12),
)

/** Run async work with a fixed concurrency limit. */
async function runPool(items, limit, worker) {
  if (items.length === 0) return
  let next = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const i = next++
      if (i >= items.length) return
      await worker(items[i], i)
    }
  })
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
  if (file.endsWith('.jpg') || file.endsWith('.jpeg')) return 'image/jpeg'
  if (file.endsWith('.png')) return 'image/png'
  if (file.endsWith('.json')) return 'application/json'
  return 'application/octet-stream'
}

function shouldUpload(file) {
  if (file === 'meta.json' || file.endsWith('.thumb.webp')) return true
  if (ONLY === 'thumbs') return false
  if (file.endsWith('.jpg') || file.endsWith('.jpeg') || file.endsWith('.png')) {
    return true
  }
  return false
}

function listGroups() {
  return readdirSync(packRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()
}

function listSets(group) {
  const dir = path.join(packRoot, group)
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()
}

function pickCover(files) {
  if (files.includes('1.thumb.webp')) return '1.thumb.webp'
  const thumbs = files.filter((f) => f.endsWith('.thumb.webp')).sort()
  return thumbs[0] ?? null
}

function sceneEntries(files) {
  const thumbs = files
    .filter((f) => f.endsWith('.thumb.webp'))
    .sort((a, b) => {
      const na = Number(a.replace(/\.thumb\.webp$/, ''))
      const nb = Number(b.replace(/\.thumb\.webp$/, ''))
      if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb
      return a.localeCompare(b)
    })
  return thumbs.map((thumb) => {
    const stem = thumb.replace(/\.thumb\.webp$/, '')
    const jpg = files.includes(`${stem}.jpg`)
      ? `${stem}.jpg`
      : files.includes(`${stem}.jpeg`)
        ? `${stem}.jpeg`
        : null
    return { name: `${stem}.jpg`, thumbFile: thumb, imageFile: jpg }
  })
}

async function main() {
  if (!existsSync(packRoot)) {
    throw new Error(
      `Missing ${packRoot} â€?run node scripts/download-aicgy-templates.mjs first`,
    )
  }

  const endpoint = requireEnv('S3_ENDPOINT')
  const region = process.env.S3_REGION || 'cn-beijing'
  const bucket = requireEnv('S3_BUCKET')
  const accessKeyId = requireEnv('S3_ACCESS_KEY')
  const secretAccessKey = requireEnv('S3_SECRET_KEY')
  const forcePathStyle = (process.env.S3_FORCE_PATH_STYLE ?? 'false') === 'true'
  const prefix = normalizePrefix(process.env.S3_OBJECT_PREFIX)

  console.log(
    JSON.stringify({
      mode: 'direct-no-proxy',
      endpoint,
      bucket,
      prefix,
      only: ONLY,
      skipExisting: SKIP_EXISTING,
      concurrency: CONCURRENCY,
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

  let publicAclOk = true

  function isAclRejected(err) {
    const name =
      err && typeof err === 'object' && 'name' in err ? String(err.name) : ''
    const msg = err instanceof Error ? err.message : String(err)
    return /AccessControlListNotSupported|InvalidArgument|NotImplemented|AccessDenied|ACL|public-read|canned/i.test(
      `${name} ${msg}`,
    )
  }

  function copySource(key) {
    return `${bucket}/${key
      .split('/')
      .map((part) => encodeURIComponent(part))
      .join('/')}`
  }

  /**
   * `build(withAcl)` must be safe to call twice (fresh body each time).
   * A refused public ACL does not fail the object; later objects stay private.
   */
  async function sendWithAcl(build) {
    if (!publicAclOk) {
      await client.send(build(false))
      return
    }
    try {
      await client.send(build(true))
    } catch (err) {
      if (!isAclRejected(err)) throw err
      try {
        await client.send(build(false))
      } catch {
        throw err
      }
      if (publicAclOk) {
        publicAclOk = false
        console.warn(
          'public-read ACL refused for aicgy/image; objects stay private. Set CATALOG_MEDIA_PUBLIC=false so the API uses a 7-day stable signature instead of a public URL.',
        )
      }
    }
  }

  async function headObject(key) {
    try {
      return await client.send(
        new HeadObjectCommand({ Bucket: bucket, Key: key }),
      )
    } catch {
      return null
    }
  }

  function headersLookStable(head) {
    return (
      head?.CacheControl === CACHE_CONTROL &&
      String(head?.ContentDisposition || '')
        .toLowerCase()
        .includes('inline')
    )
  }

  async function stampObject(key, contentType) {
    await sendWithAcl(
      (withAcl) =>
        new CopyObjectCommand({
          Bucket: bucket,
          Key: key,
          CopySource: copySource(key),
          MetadataDirective: 'REPLACE',
          ContentType: contentType,
          CacheControl: CACHE_CONTROL,
          ContentDisposition: CONTENT_DISPOSITION,
          ...(withAcl ? { ACL: 'public-read' } : {}),
        }),
    )
  }

  async function putFile(logicalKey, absPath) {
    const Key = physicalKey(prefix, logicalKey)
    const ContentType = contentTypeFor(absPath)
    const head = await headObject(Key)
    if (head && SKIP_EXISTING) {
      if (headersLookStable(head) && !STAMP_HEADERS) {
        return { key: logicalKey, skipped: true, stamped: false }
      }
      await stampObject(Key, head.ContentType || ContentType)
      return { key: logicalKey, skipped: false, stamped: true }
    }
    await sendWithAcl(
      (withAcl) =>
        new PutObjectCommand({
          Bucket: bucket,
          Key,
          Body: createReadStream(absPath),
          ContentType,
          ContentLength: statSync(absPath).size,
          CacheControl: CACHE_CONTROL,
          ContentDisposition: CONTENT_DISPOSITION,
          ...(withAcl ? { ACL: 'public-read' } : {}),
        }),
    )
    return { key: logicalKey, skipped: false, stamped: false }
  }

  const groups = listGroups()
  const index = { version: 1, groups, sets: [] }
  /** @type {Array<{ group: string, setId: string, files: string[] }>} */
  const work = []

  for (const group of groups) {
    for (const setId of listSets(group)) {
      const setDir = path.join(packRoot, group, setId)
      const files = readdirSync(setDir).filter((f) => {
        try {
          return statSync(path.join(setDir, f)).isFile()
        } catch {
          return false
        }
      })
      const coverFile = pickCover(files)
      const scenes = sceneEntries(files)
      index.sets.push({
        id: setId,
        group,
        name: setId,
        count: scenes.length,
        coverKey: coverFile
          ? `aicgy/image/${group}/${setId}/${coverFile}`
          : null,
        scenes: scenes.map((s) => ({
          name: s.name,
          thumbKey: `aicgy/image/${group}/${setId}/${s.thumbFile}`,
          imageKey: s.imageFile
            ? `aicgy/image/${group}/${setId}/${s.imageFile}`
            : null,
        })),
      })
      work.push({ group, setId, files })
    }
  }

  async function putIndex() {
    const indexLogical = 'aicgy/image/index.json'
    const indexBody = Buffer.from(JSON.stringify(index), 'utf8')
    const indexKey = physicalKey(prefix, indexLogical)
    await sendWithAcl(
      (withAcl) =>
        new PutObjectCommand({
          Bucket: bucket,
          Key: indexKey,
          Body: indexBody,
          ContentType: 'application/json',
          CacheControl: CACHE_CONTROL,
          ContentDisposition: CONTENT_DISPOSITION,
          ...(withAcl ? { ACL: 'public-read' } : {}),
        }),
    )
    return indexLogical
  }

  // Publish catalog index first so API can list sets while bytes upload.
  const indexKeyEarly = await putIndex()
  console.log(`index_ready ${indexKeyEarly} sets=${index.sets.length}`)

  let uploaded = 0
  let skipped = 0
  let stamped = 0
  let failed = 0
  let reported = 0

  /** @type {Array<{ logical: string, absPath: string }>} */
  const jobs = []
  for (const { group, setId, files } of work) {
    const setDir = path.join(packRoot, group, setId)
    for (const file of files) {
      if (!shouldUpload(file)) continue
      jobs.push({
        logical: `aicgy/image/${group}/${setId}/${file}`,
        absPath: path.join(setDir, file),
      })
    }
  }

  console.log(`upload_jobs=${jobs.length} concurrency=${CONCURRENCY}`)

  await runPool(jobs, CONCURRENCY, async (job) => {
    try {
      const r = await putFile(job.logical, job.absPath)
      if (r.stamped) stamped += 1
      else if (r.skipped) skipped += 1
      else uploaded += 1
    } catch (err) {
      failed += 1
      console.warn(
        `fail ${job.logical}:`,
        err instanceof Error ? err.message : err,
      )
    }
    const done = uploaded + skipped + stamped
    if (done - reported >= 50) {
      reported = done
      console.log(
        `progress uploaded=${uploaded} stamped=${stamped} skipped=${skipped} failed=${failed}`,
      )
    }
  })

  await putIndex()

  console.log(
    JSON.stringify(
      {
        ok: failed === 0,
        groups: groups.length,
        sets: index.sets.length,
        uploaded,
        stamped,
        skipped,
        failed,
        publicRead: publicAclOk,
        indexKey: indexKeyEarly,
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
