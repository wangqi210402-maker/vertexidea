/**
 * Backfill `dur:N` tags on video templates missing a duration badge tag.
 * Probes `preview_video_url` with ffprobe (same helper as job duration gates).
 *
 * Usage (repo root):
 *   pnpm --filter @vertexidea/api backfill:template-durations
 *   node --env-file=deploy/.env apps/api/node_modules/tsx/dist/cli.mjs apps/api/scripts/backfill-template-durations.ts
 *
 * Env: DATABASE_URL. Optional: BACKFILL_LIMIT=100
 * Requires ffprobe on PATH. Skips non-http preview URLs and probe failures.
 */
import { loadConfig } from '../src/config/env.js'
import { closePg, createPg } from '../src/infra/pg.js'
import { probeHttpVideoDurationSec } from '../src/modules/generation/videogen-duration.js'

const limit = Math.max(
  1,
  Number.parseInt(process.env.BACKFILL_LIMIT ?? '200', 10) || 200,
)

function nextTags(existing: string[] | null, sec: number): string[] {
  const base = (existing ?? []).filter((t) => !t.startsWith('dur:'))
  return [...base, `dur:${sec}`]
}

async function main() {
  const cfg = loadConfig(process.env)
  const pg = createPg(cfg.DATABASE_URL)

  let updated = 0
  let skipped = 0
  let failed = 0

  try {
    const rows = await pg.sql<
      {
        id: string
        preview_video_url: string
        tags: string[] | null
        title: string
      }[]
    >`
      select id, preview_video_url, tags, title
      from templates
      where kind = 'video'
        and preview_video_url is not null
        and btrim(preview_video_url) <> ''
        and not exists (
          select 1
          from unnest(coalesce(tags, '{}'::text[])) as t(tag)
          where tag like 'dur:%'
        )
      order by updated_at asc
      limit ${limit}
    `

    console.log('candidates', rows.length, 'limit', limit)

    for (const row of rows) {
      const url = row.preview_video_url.trim()
      if (!/^https?:\/\//i.test(url)) {
        skipped += 1
        console.log('skip non-http', row.id, row.title)
        continue
      }
      const sec = await probeHttpVideoDurationSec(url)
      if (sec == null || !Number.isFinite(sec) || sec < 1) {
        failed += 1
        console.warn('probe failed', row.id, row.title)
        continue
      }
      const whole = Math.round(sec)
      const tags = nextTags(row.tags, whole)
      await pg.sql`
        update templates
        set tags = ${tags},
            updated_at = now()
        where id = ${row.id}
      `
      updated += 1
      console.log('ok', row.id, row.title, `→ dur:${whole}`)
    }
  } finally {
    await closePg(pg)
  }

  console.log(
    JSON.stringify({ updated, skipped, failed, limit }, null, 2),
  )
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
