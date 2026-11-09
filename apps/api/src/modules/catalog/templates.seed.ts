import { eq } from 'drizzle-orm'
import { templates } from '@vertexidea/db'
import type { Db } from '../../infra/pg.js'
import type { Redis } from 'ioredis'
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

const VIDEO_TEMPLATES: SeedTpl[] = [
  // 模板中心 / 视频墙 — Shore DATA.templates
  {
    id: 'tpl_vid_01',
    title: '靴子手持踩椅坐姿快切',
    kind: 'video',
    moduleId: 'videogen',
    featureId: 'showcase',
    tags: ['产品展示', '女鞋', 'dur:0:14'],
  },
  {
    id: 'tpl_vid_02',
    title: '靴子展示（细节）',
    kind: 'video',
    moduleId: 'videogen',
    featureId: 'showcase',
    tags: ['产品展示', '女鞋', 'dur:0:12'],
  },
  {
    id: 'tpl_vid_03',
    title: '短靴展示 三视角',
    kind: 'video',
    moduleId: 'videogen',
    featureId: 'showcase',
    tags: ['产品展示', '女鞋', 'dur:0:15'],
  },
  {
    id: 'tpl_vid_04',
    title: '皮料细节和工艺',
    kind: 'video',
    moduleId: 'videogen',
    featureId: 'showcase',
    tags: ['产品展示', '女鞋', 'dur:0:18'],
  },
  {
    id: 'tpl_vid_05',
    title: '上脚试穿 走两步',
    kind: 'video',
    moduleId: 'videogen',
    featureId: 'showcase',
    tags: ['单人展示', '剧情演绎', '女鞋', 'dur:0:22'],
  },
  {
    id: 'tpl_vid_06',
    title: '开箱 拆盒手感',
    kind: 'video',
    moduleId: 'videogen',
    featureId: 'story',
    tags: ['剧情演绎', '女鞋', 'dur:0:26'],
  },
  {
    id: 'tpl_vid_07',
    title: '通勤换装 一天三套',
    kind: 'video',
    moduleId: 'videogen',
    featureId: 'outfit',
    tags: ['穿搭', '女鞋', 'dur:0:30'],
  },
  {
    id: 'tpl_vid_08',
    title: '雨雪天防滑实测',
    kind: 'video',
    moduleId: 'videogen',
    featureId: 'story',
    tags: ['剧情演绎', '女鞋', 'dur:0:24'],
  },
  {
    id: 'tpl_vid_09',
    title: '口播 卖点三条',
    kind: 'video',
    moduleId: 'videogen',
    featureId: 'talking',
    tags: ['口播', '女鞋', 'dur:0:35'],
  },
  {
    id: 'tpl_vid_10',
    title: '平铺摆拍 极简',
    kind: 'video',
    moduleId: 'videogen',
    featureId: 'showcase',
    tags: ['产品展示', '女鞋', 'dur:0:10'],
  },
  {
    id: 'tpl_vid_11',
    title: '双人同框 情侣款',
    kind: 'video',
    moduleId: 'videogen',
    featureId: 'outfit',
    tags: ['穿搭', '女鞋', 'dur:0:28'],
  },
  {
    id: 'tpl_vid_12',
    title: '细节微距 拉链五金',
    kind: 'video',
    moduleId: 'videogen',
    featureId: 'showcase',
    tags: ['产品展示', '女鞋', 'dur:0:14'],
  },
  // Shore ZY_TPL 智影墙
  {
    id: 'tpl_vid_zy_01',
    title: '短靴·复古室内·多角度动态特写',
    kind: 'video',
    moduleId: 'videogen',
    featureId: 'showcase',
    tags: ['产品展示', '女鞋', 'dur:0:15'],
  },
  {
    id: 'tpl_vid_zy_02',
    title: '雪地靴·户外雪景·防滑实测',
    kind: 'video',
    moduleId: 'videogen',
    featureId: 'story',
    tags: ['剧情演绎', '女鞋', 'dur:0:18'],
  },
  {
    id: 'tpl_vid_zy_03',
    title: '乐福鞋·极简白底棚·多角度上身',
    kind: 'video',
    moduleId: 'videogen',
    featureId: 'showcase',
    tags: ['产品展示', '女鞋', 'dur:0:12'],
  },
  {
    id: 'tpl_vid_zy_04',
    title: '马丁靴·街头夜景·氛围感扫街',
    kind: 'video',
    moduleId: 'videogen',
    featureId: 'outfit',
    tags: ['穿搭', '剧情演绎', '女鞋', 'dur:0:20'],
  },
  {
    id: 'tpl_vid_zy_05',
    title: '切尔西靴·木质地台·材质特写',
    kind: 'video',
    moduleId: 'videogen',
    featureId: 'showcase',
    tags: ['产品展示', '女鞋', 'dur:0:14'],
  },
  {
    id: 'tpl_vid_zy_06',
    title: '细跟短靴·复古洋房·电影感实拍',
    kind: 'video',
    moduleId: 'videogen',
    featureId: 'story',
    tags: ['剧情演绎', '女鞋', 'dur:0:22'],
  },
  {
    id: 'tpl_vid_zy_07',
    title: '粗跟踝靴·纯色背景·卖点演示',
    kind: 'video',
    moduleId: 'videogen',
    featureId: 'talking',
    tags: ['口播', '产品展示', '女鞋', 'dur:0:16'],
  },
  {
    id: 'tpl_vid_zy_08',
    title: '长筒靴·城市街拍·秋冬 OOTD',
    kind: 'video',
    moduleId: 'videogen',
    featureId: 'outfit',
    tags: ['穿搭', '女鞋', 'dur:0:19'],
  },
]

export const DEMO_TEMPLATE_SEEDS: readonly SeedTpl[] = [
  ...IMAGE_TEMPLATES,
  ...VIDEO_TEMPLATES,
]

/** Aicgy pack thumbs served by Vite from `apps/web/public/mock/templates/`. */
const MOCK_IMG_COUNT = 32
const MOCK_VID_COUNT = 16

function mockImg(n: number): string {
  return `/mock/templates/img-${String((n % MOCK_IMG_COUNT) + 1).padStart(2, '0')}.webp`
}

function mockVidThumb(n: number): string {
  return `/mock/templates/video/vid-${String((n % MOCK_VID_COUNT) + 1).padStart(2, '0')}.webp`
}

function mockVidPreview(n: number): string {
  return `/mock/templates/video/vid-${String((n % MOCK_VID_COUNT) + 1).padStart(2, '0')}.mp4`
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

  for (const def of DEMO_TEMPLATE_SEEDS) {
    const slot = def.kind === 'video' ? vidIdx++ : imgIdx++
    const thumbUrl =
      def.thumbUrl ??
      (def.kind === 'video' ? mockVidThumb(slot) : mockImg(slot))
    const previewVideoUrl =
      def.kind === 'video'
        ? (def.previewVideoUrl ?? mockVidPreview(slot))
        : null
    const [existing] = await db
      .select({
        id: templates.id,
        thumbUrl: templates.thumbUrl,
        previewVideoUrl: templates.previewVideoUrl,
      })
      .from(templates)
      .where(eq(templates.id, def.id))
      .limit(1)

    if (existing) {
      if (
        existing.thumbUrl !== thumbUrl ||
        (existing.previewVideoUrl ?? null) !== (previewVideoUrl ?? null)
      ) {
        await db
          .update(templates)
          .set({
            thumbUrl,
            previewVideoUrl,
            title: def.title,
            tags: def.tags,
            featureId: def.featureId ?? null,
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
      } else {
        skipped += 1
      }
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

  return { inserted, updated, skipped }
}
