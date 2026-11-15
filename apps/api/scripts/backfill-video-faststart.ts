/**
 * Remux existing video objects with ffmpeg `+faststart` (moov before mdat)
 * so browsers can progressive Range-play signed MP4 URLs.
 *
 * Usage (repo root):
 *   pnpm --filter @vertexidea/api backfill:video-faststart
 *
 * Env: DATABASE_URL + S3_* (same as API). Optional: BACKFILL_LIMIT=50
 * Requires ffmpeg on PATH. Skips objects already faststart / non-MP4.
 * If Range play still fails in the browser, run `pnpm --filter @vertexidea/api ensure:tos-cors`.
 */
import { loadConfig } from '../src/config/env.js'
import {
  isMp4Faststart,
  looksLikeMp4,
  rewriteMp4Faststart,
} from '../src/infra/video-progressive.js'
import { createObjectStoreReady } from '../src/infra/object-store.js'
import { closePg, createPg } from '../src/infra/pg.js'

const limit = Math.max(
  1,
  Number.parseInt(process.env.BACKFILL_LIMIT ?? '50', 10) || 50,
)

async function remuxKey(
  objects: Awaited<ReturnType<typeof createObjectStoreReady>>,
  key: string,
  label: string,
): Promise<'updated' | 'skipped' | 'failed'> {
  try {
    const obj = await objects.getObject(key)
    if (!looksLikeMp4(obj.body)) return 'skipped'
    if (isMp4Faststart(obj.body)) return 'skipped'
    const next = await rewriteMp4Faststart(obj.body)
    if (next === obj.body || !isMp4Faststart(next)) return 'failed'
    await objects.put({
      key,
      body: next,
      contentType: obj.contentType || 'video/mp4',
    })
    console.log(label, key, '→ faststart', next.byteLength, 'bytes')
    return 'updated'
  } catch (err) {
    console.warn(label, key, err instanceof Error ? err.message : err)
    return 'failed'
  }
}

async function main() {
  const cfg = loadConfig(process.env)
  const pg = createPg(cfg.DATABASE_URL)
  const objects = await createObjectStoreReady(cfg)

  let updated = 0
  let skipped = 0
  let failed = 0

  try {
    const videoOutRows = await pg.sql<{ id: string; object_key: string }[]>`
      select id, object_key
      from job_outputs
      where object_key is not null
        and kind = 'video'
        and object_key ~* '\\.(mp4|mov)$'
      order by created_at desc
      limit ${limit}
    `
    for (const row of videoOutRows) {
      const r = await remuxKey(objects, row.object_key, `job_output ${row.id}`)
      if (r === 'updated') updated += 1
      else if (r === 'skipped') skipped += 1
      else failed += 1
    }

    const videoAssetRows = await pg.sql<{ id: string; object_key: string }[]>`
      select id, object_key
      from assets
      where object_key is not null
        and kind = 'video'
        and object_key ~* '\\.(mp4|mov)$'
      order by created_at desc
      limit ${limit}
    `
    for (const row of videoAssetRows) {
      const r = await remuxKey(objects, row.object_key, `asset ${row.id}`)
      if (r === 'updated') updated += 1
      else if (r === 'skipped') skipped += 1
      else failed += 1
    }

    console.log(JSON.stringify({ updated, skipped, failed, limit }, null, 2))
  } finally {
    await closePg(pg)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
