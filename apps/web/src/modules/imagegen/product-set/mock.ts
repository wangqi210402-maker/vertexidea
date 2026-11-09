import type { ProductSetPort } from './port'
import type {
  ProductPick,
  ScenePick,
  SceneSetDetail,
  SceneSetSummary,
} from './types'

/** Deterministic placeholder images for UI review (no TOS dependency). */
function img(seed: string, w = 640, h = 800): string {
  return `https://picsum.photos/seed/${encodeURIComponent(seed)}/${w}/${h}`
}

const MOCK_PRODUCTS: ProductPick[] = [
  {
    id: 'prod-hb-7538',
    name: 'HB-7538R 短靴',
    sku: 'HB-7538R',
    category: '靴类',
    url: img('shoe-prod-7538', 480, 480),
    assetCount: 3,
  },
  {
    id: 'prod-hb-7712',
    name: 'HB-7712 浅口',
    sku: 'HB-7712',
    category: '女鞋',
    url: img('shoe-prod-7712', 480, 480),
    assetCount: 2,
  },
  {
    id: 'prod-nd-2201',
    name: '南帝 ND-2201',
    sku: 'ND-2201',
    category: '女鞋',
    url: img('shoe-prod-2201', 480, 480),
    assetCount: 4,
  },
  {
    id: 'prod-xk-9901',
    name: 'XK-9901 玛丽珍',
    sku: 'XK-9901',
    category: '女鞋',
    url: img('shoe-prod-9901', 480, 480),
    assetCount: 1,
  },
]

const PRODUCT_CATEGORIES = [
  ...new Set(MOCK_PRODUCTS.map((p) => p.category).filter(Boolean)),
] as string[]

function scenesFor(
  setId: string,
  setName: string,
  names: string[],
  category: string,
): ScenePick[] {
  return names.map((name, i) => {
    const seed = `${setId}-sc-${i}`
    return {
      id: `${setId}-${i}`,
      name,
      category,
      folderKey: setName,
      setId,
      thumbUrl: img(seed, 360, 480),
      imageUrl: img(seed, 720, 960),
    }
  })
}

const MOCK_DETAILS: SceneSetDetail[] = [
  {
    id: 'studio-white-18',
    group: '棚拍',
    name: '白底棚拍 · 18 景',
    count: 6,
    coverUrl: img('set-studio-cover', 400, 520),
    scenes: scenesFor(
      'studio-white-18',
      '白底棚拍 · 18 景',
      ['正面主图', '侧面 45°', '背面细节', '鞋头特写', '上脚棚拍', '组合陈列'],
      '棚拍',
    ),
  },
  {
    id: 'street-soft-12',
    group: '街拍',
    name: '浅色街拍 · 12 景',
    count: 5,
    coverUrl: img('set-street-cover', 400, 520),
    scenes: scenesFor(
      'street-soft-12',
      '浅色街拍 · 12 景',
      ['咖啡馆窗边', '步行街侧光', '公园步道', '地铁口远景', '橱窗反射'],
      '街拍',
    ),
  },
  {
    id: 'festive-warm-9',
    group: '节日',
    name: '暖色节日 · 9 景',
    count: 4,
    coverUrl: img('set-festive-cover', 400, 520),
    scenes: scenesFor(
      'festive-warm-9',
      '暖色节日 · 9 景',
      ['红金主图', '礼盒场景', '暖光上脚', '详情纹理'],
      '节日',
    ),
  },
  {
    id: 'detail-close-8',
    group: '细节',
    name: '材质细节 · 8 景',
    count: 4,
    coverUrl: img('set-detail-cover', 400, 520),
    scenes: scenesFor(
      'detail-close-8',
      '材质细节 · 8 景',
      ['鞋面材质', '跟型特写', '内里缝线', '鞋底纹路'],
      '细节',
    ),
  },
  {
    id: 'model-pose-15',
    group: '模特',
    name: '姿势套图 · 15 景',
    count: 5,
    coverUrl: img('set-model-cover', 400, 520),
    scenes: scenesFor(
      'model-pose-15',
      '姿势套图 · 15 景',
      ['站姿正面', '迈步侧拍', '坐姿展示', '叠腿特写', '回眸构图'],
      '模特',
    ),
  },
  {
    id: 'ecom-main-1x1',
    group: '主图',
    name: '1:1 主图套',
    count: 5,
    coverUrl: img('set-main-cover', 400, 400),
    scenes: scenesFor(
      'ecom-main-1x1',
      '1:1 主图套',
      ['主图位 1', '主图位 2', '主图位 3', '主图位 4', '主图位 5'],
      '主图',
    ),
  },
]

const SCENE_CATALOG: ScenePick[] = MOCK_DETAILS.flatMap((d) => d.scenes)

export const MOCK_PRODUCT_CATEGORIES = ['all', ...PRODUCT_CATEGORIES]

export const MOCK_SCENE_CATEGORIES = [
  'all',
  ...new Set(MOCK_DETAILS.map((d) => d.group)),
]

const byKey = new Map(
  MOCK_DETAILS.map((d) => [`${d.group}/${d.id}`, d] as const),
)

/** Per-group uploads kept in mock memory for multi-group UI review. */
const localUploadsByGroup = new Map<
  string,
  { products: ProductPick[]; scenes: ScenePick[] }
>()

function groupBucket(groupId: string) {
  let hit = localUploadsByGroup.get(groupId)
  if (!hit) {
    hit = { products: [], scenes: [] }
    localUploadsByGroup.set(groupId, hit)
  }
  return hit
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

function filterProducts(
  rows: ProductPick[],
  query?: { category?: string; q?: string },
): ProductPick[] {
  let out = rows
  const cat = query?.category
  if (cat && cat !== 'all') {
    out = out.filter((p) => p.category === cat)
  }
  const q = query?.q?.trim().toLowerCase()
  if (q) {
    out = out.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.sku?.toLowerCase().includes(q) ?? false),
    )
  }
  return out
}

function filterScenes(
  rows: ScenePick[],
  query?: { category?: string; q?: string },
): ScenePick[] {
  let out = rows
  const cat = query?.category
  if (cat && cat !== 'all') {
    out = out.filter((s) => s.category === cat)
  }
  const q = query?.q?.trim().toLowerCase()
  if (q) {
    out = out.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.category?.toLowerCase().includes(q) ?? false),
    )
  }
  return out
}

/**
 * In-memory mock port — tests / offline UI only.
 * Production default is `apiProductSetPort`.
 */
export const mockProductSetPort: ProductSetPort = {
  async listProducts(query) {
    await delay(180)
    return filterProducts(
      MOCK_PRODUCTS.map((p) => ({ ...p, removable: true })),
      query,
    )
  },

  async listSceneCatalog(query) {
    await delay(160)
    return filterScenes(
      SCENE_CATALOG.map((s) => ({ ...s, removable: true, assetId: s.id })),
      query,
    )
  },

  async listProductCategories() {
    return MOCK_PRODUCT_CATEGORIES
  },

  async listSceneCategories() {
    return MOCK_SCENE_CATEGORIES
  },

  async listSets(query) {
    await delay(220)
    const groups = [...new Set(MOCK_DETAILS.map((d) => d.group))]
    let sets: SceneSetSummary[] = MOCK_DETAILS.map(
      ({ scenes: _s, ...summary }) => summary,
    )
    if (query?.group && query.group !== 'all') {
      sets = sets.filter((s) => s.group === query.group)
    }
    const q = query?.q?.trim().toLowerCase()
    if (q) {
      sets = sets.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.group.toLowerCase().includes(q),
      )
    }
    return { groups, sets }
  },

  async getSet(group, id) {
    await delay(200)
    const hit = byKey.get(`${group}/${id}`)
    if (!hit) throw new Error(`套图不存在：${group}/${id}`)
    return {
      ...hit,
      scenes: hit.scenes.map((s) => ({ ...s })),
    }
  },

  async uploadProduct(file) {
    await delay(120)
    const id = `local-prod-${crypto.randomUUID()}`
    const url = URL.createObjectURL(file)
    return {
      id,
      name: file.name.replace(/\.[^.]+$/, '') || '本地商品图',
      url,
      sku: null,
      category: '本地上传',
      assetCount: 1,
      removable: true,
    }
  },

  async uploadScene(file) {
    await delay(120)
    const id = `local-fx-${crypto.randomUUID()}`
    const url = URL.createObjectURL(file)
    return {
      id,
      name: file.name.replace(/\.[^.]+$/, '') || '本地效果图',
      thumbUrl: url,
      imageUrl: url,
      category: '本地上传',
      folderKey: '本地上传',
      assetId: id,
      removable: true,
    }
  },

  async deleteProduct(_id) {
    await delay(80)
  },

  async deleteScene(_scene) {
    await delay(80)
  },

  async quoteReplacePoints() {
    return 40
  },

  async generate(req) {
    await delay(650)
    const jobCount = req.groups.reduce(
      (n, g) => n + g.products.length * g.scenes.length,
      0,
    )
    if (jobCount < 1) {
      throw new Error('请至少在一组中同时选择商品与效果图')
    }
    const jobIds = Array.from(
      { length: jobCount },
      (_, i) => `mock-job-${Date.now().toString(36)}-${i}`,
    )
    const estimatedPoints = req.pointsPerJob * jobCount
    const note = req.note?.trim()
    return {
      jobIds,
      estimatedPoints,
      chargedPoints: estimatedPoints,
      message: `【Mock】已模拟排队 ${jobIds.length} 个任务 · 预估 ${estimatedPoints} 积分${note ? ` · 备注：${note}` : ''}`,
    }
  },
}

/** Mock-only helpers for per-group local uploads (not on wire port yet). */
export const mockProductSetGroupStore = {
  productsForGroup(groupId: string, query?: { category?: string; q?: string }) {
    const bucket = groupBucket(groupId)
    const merged = [
      ...bucket.products,
      ...filterProducts(MOCK_PRODUCTS, query),
    ]
    return merged
  },

  scenesForGroup(groupId: string, query?: { category?: string; q?: string }) {
    const bucket = groupBucket(groupId)
    const merged = [...bucket.scenes, ...filterScenes(SCENE_CATALOG, query)]
    return merged
  },

  addProduct(groupId: string, pick: ProductPick) {
    groupBucket(groupId).products.unshift(pick)
  },

  addScene(groupId: string, pick: ScenePick) {
    groupBucket(groupId).scenes.unshift(pick)
  },

  removeProduct(groupId: string, id: string) {
    const bucket = groupBucket(groupId)
    bucket.products = bucket.products.filter((p) => p.id !== id)
  },

  removeScene(groupId: string, id: string) {
    const bucket = groupBucket(groupId)
    bucket.scenes = bucket.scenes.filter((s) => s.id !== id)
  },
}
