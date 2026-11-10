/**
 * Backfill web-preview siblings (`.thumb.webp`) for product_assets, assets,
 * image_set_scenes, and job_outputs missing thumb_object_key.
 *
 * Usage (repo root):
 *   pnpm --filter @vertexidea/api backfill:media-thumbs
 *   node --env-file=deploy/.env apps/api/node_modules/tsx/dist/cli.mjs apps/api/scripts/backfill-media-thumbs.ts
 *
 * Env: DATABASE_URL + S3_* (same as API). Optional: BACKFILL_LIMIT=100
 */
import { loadConfig } from '../src/config/env.js'
import { ensureObjectThumb } from '../src/infra/image-thumb.js'
import { createObjectStoreReady } from '../src/infra/object-store.js'
import { closePg, createPg } from '../src/infra/pg.js'

const limit = Math.max(
  1,
  Number.parseInt(process.env.BACKFILL_LIMIT ?? '500', 10) || 500,
)

async function main() {
  const cfg = loadConfig(process.env)
  const pg = createPg(cfg.DATABASE_URL)
  const objects = await createObjectStoreReady(cfg)

  let updated = 0
  let failed = 0

  try {
    // product_assets
    const productRows = await pg.sql<
      { id: string; object_key: string; product_id: string }[]
    >`
      select id, object_key, product_id
      from product_assets
      where thumb_object_key is null
        and object_key ~* '\\.(jpe?g|png|webp|gif)$'
      order by created_at asc
      limit ${limit}
    `
    for (const row of productRows) {
      const thumb = await ensureObjectThumb(objects, row.object_key)
      if (!thumb) {
        failed += 1
        continue
      }
      await pg.sql`
        update product_assets
        set thumb_object_key = ${thumb}
        where id = ${row.id}
      `
      await pg.sql`
        update products
        set cover_thumb_object_key = ${thumb}
        where id = ${row.product_id}
          and cover_object_key = ${row.object_key}
          and (cover_thumb_object_key is null or cover_thumb_object_key = '')
      `
      updated += 1
      console.log('product_asset', row.id, '→', thumb)
    }

    // assets library
    const assetRows = await pg.sql<{ id: string; object_key: string }[]>`
      select id, object_key
      from assets
      where thumb_object_key is null
        and object_key is not null
        and object_key ~* '\\.(jpe?g|png|webp|gif)$'
        and kind = 'image'
      order by created_at asc
      limit ${limit}
    `
    for (const row of assetRows) {
      const thumb = await ensureObjectThumb(objects, row.object_key)
      if (!thumb) {
        failed += 1
        continue
      }
      await pg.sql`
        update assets set thumb_object_key = ${thumb} where id = ${row.id}
      `
      updated += 1
      console.log('asset', row.id, '→', thumb)
    }

    // image_set_scenes
    const sceneRows = await pg.sql<
      { id: string; object_key: string; thumb_object_key: string | null }[]
    >`
      select id, object_key, thumb_object_key
      from image_set_scenes
      where (thumb_object_key is null or thumb_object_key = object_key)
        and object_key ~* '\\.(jpe?g|png|webp|gif)$'
      order by created_at asc
      limit ${limit}
    `
    for (const row of sceneRows) {
      const thumb = await ensureObjectThumb(objects, row.object_key)
      if (!thumb) {
        failed += 1
        continue
      }
      await pg.sql`
        update image_set_scenes
        set thumb_object_key = ${thumb}
        where id = ${row.id}
      `
      updated += 1
      console.log('image_set_scene', row.id, '→', thumb)
    }

    // job_outputs
    const outRows = await pg.sql<{ id: string; object_key: string }[]>`
      select id, object_key
      from job_outputs
      where thumb_object_key is null
        and object_key is not null
        and kind = 'image'
        and object_key ~* '\\.(jpe?g|png|webp|gif)$'
      order by created_at asc
      limit ${limit}
    `
    for (const row of outRows) {
      const thumb = await ensureObjectThumb(objects, row.object_key)
      if (!thumb) {
        failed += 1
        continue
      }
      await pg.sql`
        update job_outputs
        set thumb_object_key = ${thumb}
        where id = ${row.id}
      `
      updated += 1
      console.log('job_output', row.id, '→', thumb)
    }

    console.log(JSON.stringify({ updated, failed, limit }, null, 2))
  } finally {
    await closePg(pg)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
