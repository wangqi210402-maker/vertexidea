import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { and, eq, like, notInArray } from 'drizzle-orm'
import { templates } from '@vertexidea/db'
import type { Redis } from 'ioredis'
import type { Db } from '../../infra/pg.js'
import { RedisEntitySearch } from '../../infra/search-index.js'

type SeedTpl = {
  id: string
  title: string
  kind: 'image' | 'video'
  moduleId: string
  featureId?: string | null
  tags: string[]
  thumbUrl?: string | null
  previewVideoUrl?: string | null
  /** TOS / pack stem (e.g. V001) — 1:1 with uploaded templates/video/V00x.* */
  mediaStem?: string
}

/**
 * Demo templates for imagegen + videogen galleries / 模板中心.
 * Idempotent by deterministic id — safe on every SEED_ON_BOOT.
 */
const IMAGE_TEMPLATES: SeedTpl[] = [
  // 创意 / 精选
  {
    id: 'tpl_img_creative_01',
    title: '短靴·棚拍主图·浅灰背景',
    kind: 'image',
    moduleId: 'imagegen',
    featureId: 'creative',
    tags: ['女鞋', '短靴', '主图'],
  },
  {
    id: 'tpl_img_creative_02',
    title: '乐福鞋·通勤穿搭·街景参考',
    kind: 'image',
    moduleId: 'imagegen',
    featureId: 'creative',
    tags: ['女鞋', '乐福鞋', '穿搭'],
  },
  {
    id: 'tpl_img_creative_03',
    title: '马丁靴·秋冬氛围·暖色调',
    kind: 'image',
    moduleId: 'imagegen',
    featureId: 'creative',
    tags: ['女鞋', '马丁靴', '秋冬'],
  },
  {
    id: 'tpl_img_creative_04',
    title: '细跟短靴·细节特写·五金拉链',
    kind: 'image',
    moduleId: 'imagegen',
    featureId: 'creative',
    tags: ['女鞋', '细节'],
  },
  // 商品套图
  {
    id: 'tpl_img_product_01',
    title: '短靴三视角·白底套图',
    kind: 'image',
    moduleId: 'imagegen',
    featureId: 'product-set',
    tags: ['产品', 'white', '女鞋', '套图'],
  },
  {
    id: 'tpl_img_product_02',
    title: '乐福鞋·平铺摆拍·极简白底',
    kind: 'image',
    moduleId: 'imagegen',
    featureId: 'product-set',
    tags: ['产品', 'white', '女鞋'],
  },
  {
    id: 'tpl_img_product_03',
    title: '切尔西靴·多角度主图组合',
    kind: 'image',
    moduleId: 'imagegen',
    featureId: 'product-set',
    tags: ['产品', '女鞋', '套图'],
  },
  {
    id: 'tpl_img_product_04',
    title: '雪地靴·白底侧拍+细节',
    kind: 'image',
    moduleId: 'imagegen',
    featureId: 'product-set',
    tags: ['产品', 'white', '女鞋'],
  },
  // 背景替换 / 场景库
  {
    id: 'tpl_img_scene_01',
    title: '街景外拍·通勤场景',
    kind: 'image',
    moduleId: 'imagegen',
    featureId: 'bg-replace',
    tags: ['场景', '街景', '女鞋'],
  },
  {
    id: 'tpl_img_scene_02',
    title: '室内木质地台·氛围感',
    kind: 'image',
    moduleId: 'imagegen',
    featureId: 'bg-replace',
    tags: ['场景', '室内', '女鞋'],
  },
  {
    id: 'tpl_img_scene_03',
    title: '节日橱窗·暖光场景',
    kind: 'image',
    moduleId: 'imagegen',
    featureId: 'bg-replace',
    tags: ['场景', '节日', '女鞋'],
  },
  {
    id: 'tpl_img_scene_04',
    title: '极简棚拍·纯色换景',
    kind: 'image',
    moduleId: 'imagegen',
    featureId: 'bg-replace',
    tags: ['场景', 'scene', '女鞋'],
  },
  // 卖点合图
  {
    id: 'tpl_img_selling_01',
    title: '轻盈柔韧 透气不闷',
    kind: 'image',
    moduleId: 'imagegen',
    featureId: 'selling',
    tags: ['卖点', 'selling', '女鞋', '透气'],
  },
  {
    id: 'tpl_img_selling_02',
    title: '防滑耐磨 雨雪实测',
    kind: 'image',
    moduleId: 'imagegen',
    featureId: 'selling',
    tags: ['卖点', 'selling', '女鞋', '防滑'],
  },
  {
    id: 'tpl_img_selling_03',
    title: '头层牛皮 手工缝制',
    kind: 'image',
    moduleId: 'imagegen',
    featureId: 'selling',
    tags: ['卖点', 'selling', '女鞋', '材质'],
  },
  {
    id: 'tpl_img_selling_04',
    title: '显瘦版型 久穿不累',
    kind: 'image',
    moduleId: 'imagegen',
    featureId: 'selling',
    tags: ['卖点', 'selling', '女鞋', '版型'],
  },
  {
    id: 'tpl_img_selling_05',
    title: '官方旗舰 正品保障',
    kind: 'image',
    moduleId: 'imagegen',
    featureId: 'selling',
    tags: ['卖点', 'selling', '女鞋'],
  },
  {
    id: 'tpl_img_selling_06',
    title: '秋冬上新 限时特惠',
    kind: 'image',
    moduleId: 'imagegen',
    featureId: 'selling',
    tags: ['卖点', 'selling', '女鞋', '促销'],
  },
  {
    id: 'tpl_img_selling_07',
    title: '柔软内里 保暖不臃肿',
    kind: 'image',
    moduleId: 'imagegen',
    featureId: 'selling',
    tags: ['卖点', 'selling', '女鞋'],
  },
  {
    id: 'tpl_img_selling_08',
    title: '一鞋多穿 通勤约会',
    kind: 'image',
    moduleId: 'imagegen',
    featureId: 'selling',
    tags: ['卖点', 'selling', '女鞋', '穿搭'],
  },
  {
    id: 'tpl_img_selling_09',
    title: '深度滋养护理提示卡',
    kind: 'image',
    moduleId: 'imagegen',
    featureId: 'selling',
    tags: ['卖点', 'selling', '女鞋'],
  },
  {
    id: 'tpl_img_selling_10',
    title: '回购首选 口碑款卖点',
    kind: 'image',
    moduleId: 'imagegen',
    featureId: 'selling',
    tags: ['卖点', 'selling', '女鞋'],
  },
]

/** One Template row per aicgy pack clip (V00x) — not a fixed 20-row demo list. */
function loadSceneTitleMap(): Map<string, string> {
  const map = new Map<string, string>()
  const packRoot = path.join(repoRootFromSeed(), 'assets', 'aicgy-templates', 'video')
  if (!existsSync(packRoot)) return map

  const walk = (dir: string) => {
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const ent of entries) {
      const abs = path.join(dir, ent.name)
      if (ent.isDirectory()) {
        walk(abs)
        continue
      }
      if (!ent.isFile() || ent.name !== 'meta.json') continue
      try {
        const doc = JSON.parse(readFileSync(abs, 'utf8')) as {
          scenes?: Array<{ name?: string; fileName?: string }>
        }
        for (const sc of doc.scenes ?? []) {
          const file = sc.fileName || sc.name || ''
          const m = /^V(\d+)\.mp4$/i.exec(file)
          if (!m) continue
          const stem = `V${m[1]!.padStart(3, '0')}`
          const title = (sc.name || file).replace(/\.mp4$/i, '').trim() || stem
          map.set(stem, title)
        }
      } catch {
        /* ignore bad meta */
      }
    }
  }
  walk(packRoot)
  return map
}

function buildVideoTemplates(): SeedTpl[] {
  const stems = loadVideoStems()
  const titles = loadSceneTitleMap()
  return stems.map((stem) => ({
    id: `tpl_vid_${stem.toLowerCase()}`,
    title: titles.get(stem) ?? `视频模板 ${stem}`,
    kind: 'video' as const,
    moduleId: 'videogen',
    featureId: 'showcase',
    tags: ['视频', '产品展示', stem],
    mediaStem: stem,
  }))
}

export function getDemoTemplateSeeds(): SeedTpl[] {
  return [...IMAGE_TEMPLATES, ...buildVideoTemplates()]
}

/** Aicgy pack thumbs served by Vite from `apps/web/public/mock/templates/`. */
const MOCK_IMG_COUNT = 32
const MOCK_VID_COUNT = 16

/** Fallback stems when aicgy pack / tos-manifest is absent (matches current pack). */
const DEFAULT_VIDEO_STEMS = [
  'V001',
  'V002',
  'V003',
  'V004',
  'V006',
  'V007',
  'V008',
  'V009',
  'V010',
  'V011',
  'V012',
  'V013',
  'V014',
  'V015',
  'V016',
  'V017',
  'V018',
  'V019',
  'V020',
  'V021',
  'V022',
  'V023',
  'V024',
  'V025',
  'V026',
  'V027',
  'V028',
  'V029',
  'V030',
  'V031',
  'V032',
  'V033',
  'V034',
  'V035',
  'V036',
  'V037',
  'V038',
  'V039',
  'V040',
  'V041',
  'V042',
  'V043',
  'V044',
  'V045',
  'V046',
  'V047',
  'V049',
  'V050',
] as const

function mockImg(n: number): string {
  return `/mock/templates/img-${String((n % MOCK_IMG_COUNT) + 1).padStart(2, '0')}.webp`
}

function mockVidThumb(n: number): string {
  return `/mock/templates/video/vid-${String((n % MOCK_VID_COUNT) + 1).padStart(2, '0')}.webp`
}

function mockVidPreview(n: number): string {
  return `/mock/templates/video/vid-${String((n % MOCK_VID_COUNT) + 1).padStart(2, '0')}.mp4`
}

function normalizePublicBase(raw: string | undefined): string | null {
  const t = raw?.trim()
  if (!t) return null
  return t.replace(/\/+$/, '')
}

function repoRootFromSeed(): string {
  // apps/api/src/modules/catalog → repo root
  return path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../../../../',
  )
}

function scanVideoStems(packRoot: string): string[] {
  const ids = new Set<string>()
  const walk = (dir: string) => {
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const ent of entries) {
      const abs = path.join(dir, ent.name)
      if (ent.isDirectory()) {
        walk(abs)
        continue
      }
      if (!ent.isFile()) continue
      const m = /^V(\d+)\.mp4$/i.exec(ent.name)
      if (!m) continue
      try {
        if (!statSync(abs).isFile()) continue
      } catch {
        continue
      }
      ids.add(`V${m[1]!.padStart(3, '0')}`)
    }
  }
  walk(packRoot)
  return [...ids].sort((a, b) => a.localeCompare(b))
}

/** Prefer upload manifest / local aicgy pack; else DEFAULT_VIDEO_STEMS. */
function loadVideoStems(): string[] {
  const root = repoRootFromSeed()
  const packRoot = path.join(root, 'assets', 'aicgy-templates', 'video')
  const manifestPath = path.join(packRoot, 'tos-manifest.json')
  if (existsSync(manifestPath)) {
    try {
      const doc = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
        items?: Array<{ id?: string }>
      }
      const ids = (doc.items ?? [])
        .map((i) => i.id?.trim())
        .filter((id): id is string => Boolean(id))
      if (ids.length > 0) return ids
    } catch {
      /* fall through */
    }
  }
  if (existsSync(packRoot)) {
    const scanned = scanVideoStems(packRoot)
    if (scanned.length > 0) return scanned
  }
  return [...DEFAULT_VIDEO_STEMS]
}

function tosVidThumb(base: string, stem: string): string {
  return `${base}/templates/video/${stem}.webp`
}

function tosVidPreview(base: string, stem: string): string {
  return `${base}/templates/video/${stem}.mp4`
}

export async function seedDemoTemplates(
  db: Db,
  redis: Redis,
  opts: { orgId: string; projectId: string; userId: string },
): Promise<{ inserted: number; updated: number; skipped: number }> {
  const search = new RedisEntitySearch(redis)
  const now = new Date()
  let inserted = 0
  let updated = 0
  let skipped = 0
  let imgIdx = 0
  let vidIdx = 0
  const mediaBase = normalizePublicBase(process.env.TEMPLATE_MEDIA_PUBLIC_BASE)
  const seeds = getDemoTemplateSeeds()
  const keepVideoIds = seeds
    .filter((s) => s.kind === 'video')
    .map((s) => s.id)

  for (const def of seeds) {
    const slot = def.kind === 'video' ? vidIdx++ : imgIdx++
    const stem =
      def.kind === 'video' ? (def.mediaStem ?? null) : null
    const thumbUrl =
      def.thumbUrl ??
      (def.kind === 'video'
        ? mediaBase && stem
          ? tosVidThumb(mediaBase, stem)
          : mockVidThumb(slot)
        : mockImg(slot))
    const previewVideoUrl =
      def.kind === 'video'
        ? (def.previewVideoUrl ??
          (mediaBase && stem
            ? tosVidPreview(mediaBase, stem)
            : mockVidPreview(slot)))
        : null
    const [existing] = await db
      .select({
        id: templates.id,
        thumbUrl: templates.thumbUrl,
        previewVideoUrl: templates.previewVideoUrl,
        title: templates.title,
        origin: templates.origin,
        tags: templates.tags,
      })
      .from(templates)
      .where(eq(templates.id, def.id))
      .limit(1)

    const keptDur = (existing?.tags ?? []).find((tag) => tag.startsWith('dur:'))
    const tags =
      keptDur && !def.tags.some((tag) => tag.startsWith('dur:'))
        ? [...def.tags, keptDur]
        : def.tags

    if (existing) {
      const sameUrls =
        existing.thumbUrl === thumbUrl &&
        (existing.previewVideoUrl ?? null) === (previewVideoUrl ?? null)
      const sameTitle = existing.title === def.title
      const sameOrigin = existing.origin === 'system'
      if (sameUrls && sameTitle && sameOrigin) {
        skipped += 1
        continue
      }
      await db
        .update(templates)
        .set({
          thumbUrl,
          previewVideoUrl,
          title: def.title,
          tags,
          featureId: def.featureId ?? null,
          origin: 'system',
          updatedAt: now,
        })
        .where(eq(templates.id, def.id))
      await search.upsert(opts.orgId, 'templates', {
        id: def.id,
        text: [def.title, def.moduleId, def.featureId ?? '', def.kind],
        tags: def.tags,
        updatedAt: now.toISOString(),
        projectId: opts.projectId,
      })
      updated += 1
      continue
    }

    await db.insert(templates).values({
      id: def.id,
      orgId: opts.orgId,
      projectId: opts.projectId,
      userId: opts.userId,
      title: def.title,
      kind: def.kind,
      moduleId: def.moduleId,
      featureId: def.featureId ?? null,
      thumbUrl,
      previewVideoUrl,
      tags: def.tags,
      visibility: 'project',
      origin: 'system',
      createdAt: now,
      updatedAt: now,
    })
    await search.upsert(opts.orgId, 'templates', {
      id: def.id,
      text: [def.title, def.moduleId, def.featureId ?? '', def.kind],
      tags: def.tags,
      updatedAt: now.toISOString(),
      projectId: opts.projectId,
    })
    inserted += 1
  }

  // Drop legacy fixed 20-row demo videos (tpl_vid_01 / tpl_vid_zy_*) once pack rows exist.
  if (keepVideoIds.length > 0) {
    const obsolete = await db
      .select({ id: templates.id })
      .from(templates)
      .where(
        and(
          eq(templates.kind, 'video'),
          like(templates.id, 'tpl_vid_%'),
          notInArray(templates.id, keepVideoIds),
        ),
      )
    for (const row of obsolete) {
      await db.delete(templates).where(eq(templates.id, row.id))
      await search.remove(opts.orgId, 'templates', row.id)
    }
  }

  return { inserted, updated, skipped }
}
