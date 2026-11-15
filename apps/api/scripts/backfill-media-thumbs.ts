/**
 * Backfill web-preview siblings (`.thumb.webp`) for still-image and video
 * poster rows missing a distinct thumb_object_key, plus library parent covers.
 *
 * Usage (repo root):
 *   pnpm --filter @vertexidea/api backfill:media-thumbs
 *   node --env-file=deploy/.env apps/api/node_modules/tsx/dist/cli.mjs apps/api/scripts/backfill-media-thumbs.ts
 *
 * Env: DATABASE_URL + S3_* (same as API). Optional: BACKFILL_LIMIT=100
 * Video posters require ffmpeg on PATH.
 */
import { loadConfig } from '../src/config/env.js'
import { resolveStillImageThumb } from '../src/infra/image-thumb.js'
import { resolveVideoPosterThumb } from '../src/infra/video-thumb.js'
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
      where (thumb_object_key is null or thumb_object_key = object_key)
        and object_key ~* '\\.(jpe?g|png|webp|gif)$'
      order by created_at asc
      limit ${limit}
    `
    for (const row of productRows) {
      const thumb = await resolveStillImageThumb(objects, row.object_key, null)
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
          and (
            cover_thumb_object_key is null
            or cover_thumb_object_key = ''
            or cover_thumb_object_key = cover_object_key
          )
      `
      updated += 1
      console.log('product_asset', row.id, '→', thumb)
    }

    // assets library (stills)
    const assetRows = await pg.sql<{ id: string; object_key: string }[]>`
      select id, object_key
      from assets
      where (thumb_object_key is null or thumb_object_key = object_key)
        and object_key is not null
        and object_key ~* '\\.(jpe?g|png|webp|gif)$'
        and kind = 'image'
      order by created_at asc
      limit ${limit}
    `
    for (const row of assetRows) {
      const thumb = await resolveStillImageThumb(objects, row.object_key, null)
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

    // assets library (video posters)
    const videoAssetRows = await pg.sql<{ id: string; object_key: string }[]>`
      select id, object_key
      from assets
      where (thumb_object_key is null or thumb_object_key = object_key)
        and object_key is not null
        and object_key ~* '\\.(mp4|webm|mov)$'
        and kind = 'video'
      order by created_at asc
      limit ${limit}
    `
    for (const row of videoAssetRows) {
      const thumb = await resolveVideoPosterThumb(objects, row.object_key, null)
      if (!thumb) {
        failed += 1
        continue
      }
      await pg.sql`
        update assets set thumb_object_key = ${thumb} where id = ${row.id}
      `
      updated += 1
      console.log('asset_video', row.id, '→', thumb)
    }

    // image_set_scenes
    const imageSetSceneRows = await pg.sql<{ id: string; object_key: string }[]>`
      select id, object_key
      from image_set_scenes
      where (thumb_object_key is null or thumb_object_key = object_key)
        and object_key ~* '\\.(jpe?g|png|webp|gif)$'
      order by created_at asc
      limit ${limit}
    `
    for (const row of imageSetSceneRows) {
      const thumb = await resolveStillImageThumb(objects, row.object_key, null)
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

    // job_outputs (stills)
    const outRows = await pg.sql<{ id: string; object_key: string }[]>`
      select id, object_key
      from job_outputs
      where (thumb_object_key is null or thumb_object_key = object_key)
        and object_key is not null
        and kind = 'image'
        and object_key ~* '\\.(jpe?g|png|webp|gif)$'
      order by created_at asc
      limit ${limit}
    `
    for (const row of outRows) {
      const thumb = await resolveStillImageThumb(objects, row.object_key, null)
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

    // job_outputs (video posters)
    const videoOutRows = await pg.sql<{ id: string; object_key: string }[]>`
      select id, object_key
      from job_outputs
      where (thumb_object_key is null or thumb_object_key = object_key)
        and object_key is not null
        and kind = 'video'
        and object_key ~* '\\.(mp4|webm|mov)$'
      order by created_at asc
      limit ${limit}
    `
    for (const row of videoOutRows) {
      const thumb = await resolveVideoPosterThumb(objects, row.object_key, null)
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
      console.log('job_output_video', row.id, '→', thumb)
    }

    // library_model_slots
    const modelSlotRows = await pg.sql<
      { id: string; object_key: string; model_id: string; role: string }[]
    >`
      select id, object_key, model_id, role
      from library_model_slots
      where (thumb_object_key is null or thumb_object_key = object_key)
        and object_key ~* '\\.(jpe?g|png|webp|gif)$'
      order by created_at asc
      limit ${limit}
    `
    for (const row of modelSlotRows) {
      const thumb = await resolveStillImageThumb(objects, row.object_key, null)
      if (!thumb) {
        failed += 1
        continue
      }
      await pg.sql`
        update library_model_slots
        set thumb_object_key = ${thumb}
        where id = ${row.id}
      `
      if (row.role === 'identity') {
        await pg.sql`
          update library_models
          set
            cover_object_key = ${row.object_key},
            cover_thumb_object_key = ${thumb},
            updated_at = now()
          where id = ${row.model_id}
        `
      }
      updated += 1
      console.log('library_model_slot', row.id, '→', thumb)
    }

    // library_garment_media
    const garmentMediaRows = await pg.sql<
      { id: string; object_key: string; garment_id: string; role: string }[]
    >`
      select id, object_key, garment_id, role
      from library_garment_media
      where (thumb_object_key is null or thumb_object_key = object_key)
        and object_key ~* '\\.(jpe?g|png|webp|gif)$'
      order by created_at asc
      limit ${limit}
    `
    for (const row of garmentMediaRows) {
      const thumb = await resolveStillImageThumb(objects, row.object_key, null)
      if (!thumb) {
        failed += 1
        continue
      }
      await pg.sql`
        update library_garment_media
        set thumb_object_key = ${thumb}
        where id = ${row.id}
      `
      if (row.role === 'primary') {
        await pg.sql`
          update library_garments
          set
            cover_object_key = ${row.object_key},
            cover_thumb_object_key = ${thumb},
            updated_at = now()
          where id = ${row.garment_id}
        `
      }
      updated += 1
      console.log('library_garment_media', row.id, '→', thumb)
    }

    // library_scene_media
    const sceneMediaRows = await pg.sql<
      { id: string; object_key: string; scene_id: string; role: string }[]
    >`
      select id, object_key, scene_id, role
      from library_scene_media
      where (thumb_object_key is null or thumb_object_key = object_key)
        and object_key ~* '\\.(jpe?g|png|webp|gif)$'
      order by created_at asc
      limit ${limit}
    `
    for (const row of sceneMediaRows) {
      const thumb = await resolveStillImageThumb(objects, row.object_key, null)
      if (!thumb) {
        failed += 1
        continue
      }
      await pg.sql`
        update library_scene_media
        set thumb_object_key = ${thumb}
        where id = ${row.id}
      `
      if (row.role === 'primary') {
        await pg.sql`
          update library_scenes
          set
            cover_object_key = ${row.object_key},
            cover_thumb_object_key = ${thumb},
            updated_at = now()
          where id = ${row.scene_id}
        `
      }
      updated += 1
      console.log('library_scene_media', row.id, '→', thumb)
    }

    // Repair parent covers that still point at .thumb.webp as cover_object_key
    // when a distinct slot original exists.
    await pg.sql`
      update library_models m
      set
        cover_object_key = s.object_key,
        cover_thumb_object_key = coalesce(
          nullif(s.thumb_object_key, s.object_key),
          m.cover_object_key
        ),
        updated_at = now()
      from library_model_slots s
      where s.model_id = m.id
        and s.role = 'identity'
        and m.cover_object_key is not null
        and m.cover_object_key ~* '\\.thumb\\.(webp|jpe?g)$'
        and s.object_key !~* '\\.thumb\\.(webp|jpe?g)$'
    `

    await pg.sql`
      update library_garments g
      set
        cover_object_key = s.object_key,
        cover_thumb_object_key = coalesce(
          nullif(s.thumb_object_key, s.object_key),
          g.cover_object_key
        ),
        updated_at = now()
      from library_garment_media s
      where s.garment_id = g.id
        and s.role = 'primary'
        and g.cover_object_key is not null
        and g.cover_object_key ~* '\\.thumb\\.(webp|jpe?g)$'
        and s.object_key !~* '\\.thumb\\.(webp|jpe?g)$'
    `

    await pg.sql`
      update library_scenes sc
      set
        cover_object_key = s.object_key,
        cover_thumb_object_key = coalesce(
          nullif(s.thumb_object_key, s.object_key),
          sc.cover_object_key
        ),
        updated_at = now()
      from library_scene_media s
      where s.scene_id = sc.id
        and s.role = 'primary'
        and sc.cover_object_key is not null
        and sc.cover_object_key ~* '\\.thumb\\.(webp|jpe?g)$'
        and s.object_key !~* '\\.thumb\\.(webp|jpe?g)$'
    `

    console.log(JSON.stringify({ updated, failed, limit }, null, 2))
  } finally {
    await closePg(pg)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
