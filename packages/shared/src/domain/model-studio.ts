/**
 * Virtual model studio — text-to-image model design (no seed face / product shoe).
 * Port of model-studio skill pack rules (parse + count), not the Python runtime.
 */

export const MODEL_STUDIO_COUNT_MIN = 1
/** One submit. Presets stop at 4; a typed count may go up to this. */
export const MODEL_STUDIO_COUNT_MAX = 8
export const MODEL_STUDIO_PRESET_MAX = 4
export const MODEL_STUDIO_DEFAULT_COUNT = 2

export type ModelStudioResolution = '1K' | '2K'

export type ModelStudioRegion = 'chinese' | 'western'

export type ModelStudioAge = '40s' | '30s' | 'early twenties'

export type ModelStudioHairStyle =
  | 'long'
  | 'short'
  | 'medium'
  | 'curly'
  | 'straight'
  | 'ponytail'
  | 'bun'

export type ModelStudioHairColor =
  | 'black'
  | 'brown'
  | 'blonde'
  | 'red'
  | 'grey'

export type ModelStudioDressLength = 'mini' | 'midi' | 'maxi' | 'trousers'

export type ModelStudioGarment = 'dress' | 'skirt' | 'blazer' | 'knit'

export type ModelStudioColor =
  | 'black'
  | 'white'
  | 'ivory'
  | 'camel'
  | 'burgundy'
  | 'navy'
  | 'grey'
  | 'red'
  | 'green'

export type ModelStudioBody = 'slim' | 'curvy' | 'tall'

/** Structured constraints — null/undefined means random-fill on the worker. */
export type ModelStudioConstraints = {
  region?: ModelStudioRegion | null
  age?: ModelStudioAge | null
  hairStyle?: ModelStudioHairStyle | null
  hairColor?: ModelStudioHairColor | null
  dressLength?: ModelStudioDressLength | null
  garment?: ModelStudioGarment | null
  color?: ModelStudioColor | null
  body?: ModelStudioBody | null
}

export type ModelStudioJobInput = {
  feature: 'model-studio'
  /** Optional series name. Empty means each still is named on its own. */
  name?: string
  categoryId?: string | null
  userPrompt?: string
  region?: ModelStudioRegion
  count: number
  resolution: ModelStudioResolution
  age?: ModelStudioAge
  hairStyle?: ModelStudioHairStyle
  hairColor?: ModelStudioHairColor
  dressLength?: ModelStudioDressLength
  garment?: ModelStudioGarment
  color?: ModelStudioColor
  body?: ModelStudioBody
}

const REGION_CN = [
  '中国',
  '国内',
  '亚洲',
  '亚裔',
  '东方',
  '华人',
  '中式',
  '韩',
  '日',
]
const REGION_WEST = ['欧美', '西方', '外国', '白人', '混血', '欧式', '美式']

const AGE_RULES: { re: RegExp; age: ModelStudioAge }[] = [
  {
    re: /(40|四十|50|五十|45|六十|60)\s*岁?(以上|左右|多)?|中年|成熟|熟女|御姐|阿姨|妈妈/,
    age: '40s',
  },
  { re: /(30|三十)\s*岁/, age: '30s' },
  {
    re: /(18|20|25|二十|十八|年轻|少女|小姑娘|大学生|青春)/,
    age: 'early twenties',
  },
]

const HAIR_STYLE: { key: ModelStudioHairStyle; re: RegExp }[] = [
  { key: 'long', re: /长发|长直发|披肩|及腰|过肩/ },
  { key: 'short', re: /短发|短直|利落短发|波波头|bob/i },
  { key: 'medium', re: /中长发|齐肩|及肩/ },
  { key: 'curly', re: /卷发|波浪|大波浪|微卷|烫卷/ },
  { key: 'straight', re: /直发/ },
  { key: 'ponytail', re: /马尾|扎发/ },
  { key: 'bun', re: /盘发|丸子头|发髻/ },
]

const HAIR_COLOR: { key: ModelStudioHairColor; re: RegExp }[] = [
  { key: 'black', re: /黑发|乌发/ },
  { key: 'brown', re: /棕|栗色|咖啡色|深棕/ },
  { key: 'blonde', re: /金发|金色/ },
  { key: 'red', re: /红发|红棕/ },
  { key: 'grey', re: /灰发|白发|银发/ },
]

const DRESS_LENGTH: { key: ModelStudioDressLength; re: RegExp }[] = [
  { key: 'mini', re: /短裙|超短|迷你|mini|露腿|短款裙/i },
  { key: 'midi', re: /中长裙|及膝|过膝|膝下/ },
  { key: 'maxi', re: /长裙|及踝|拖地|maxi/i },
  { key: 'trousers', re: /裤装|长裤|直筒裤|阔腿裤|西装裤|牛仔/ },
]

const GARMENT: { key: ModelStudioGarment; re: RegExp }[] = [
  { key: 'dress', re: /连衣裙|裙子|裙装|slip|吊带裙|裹身裙|礼服/i },
  { key: 'skirt', re: /半裙|半身裙|A字裙|包臀裙/ },
  { key: 'blazer', re: /西装|小香风|外套|大衣|风衣/ },
  { key: 'knit', re: /针织|毛衣|毛衫/ },
]

const COLOR: { key: ModelStudioColor; re: RegExp }[] = [
  { key: 'black', re: /黑/ },
  { key: 'white', re: /白/ },
  { key: 'ivory', re: /米白|象牙|奶白|米色|奶油/ },
  { key: 'camel', re: /驼|卡其|燕麦/ },
  { key: 'burgundy', re: /酒红|枣红|勃艮/ },
  { key: 'navy', re: /藏青|深蓝|navy/i },
  { key: 'grey', re: /灰/ },
  { key: 'red', re: /红/ },
  { key: 'green', re: /绿/ },
]

const BODY: { key: ModelStudioBody; re: RegExp }[] = [
  { key: 'slim', re: /苗条|纤瘦|骨感/ },
  { key: 'curvy', re: /丰满|曲线|身材好|凹凸|性感/ },
  { key: 'tall', re: /高挑|高个/ },
]

function findKey<T extends string>(
  rules: { key: T; re: RegExp }[],
  text: string,
): T | null {
  for (const rule of rules) {
    if (rule.re.test(text)) return rule.key
  }
  return null
}

/** Rule-only Chinese parse (no LLM). Unmentioned dims stay null. */
export function parseModelStudioZhText(text: string): ModelStudioConstraints & {
  count?: number | null
  raw: string
} {
  const t = text.trim()
  const out: ModelStudioConstraints & { count?: number | null; raw: string } = {
    raw: t,
  }
  if (!t) return out

  if (REGION_CN.some((k) => t.includes(k))) out.region = 'chinese'
  else if (REGION_WEST.some((k) => t.includes(k))) out.region = 'western'

  for (const rule of AGE_RULES) {
    if (rule.re.test(t)) {
      out.age = rule.age
      break
    }
  }

  out.hairStyle = findKey(HAIR_STYLE, t)
  out.hairColor = findKey(HAIR_COLOR, t)
  out.dressLength = findKey(DRESS_LENGTH, t)
  out.garment = findKey(GARMENT, t)
  out.color = findKey(COLOR, t)
  out.body = findKey(BODY, t)

  const countMatch = t.match(/(\d+)\s*(张|个|幅|款)/)
  if (countMatch) {
    const n = Number(countMatch[1])
    if (Number.isFinite(n)) {
      out.count = Math.max(
        MODEL_STUDIO_COUNT_MIN,
        Math.min(MODEL_STUDIO_COUNT_MAX, Math.trunc(n)),
      )
    }
  }
  return out
}

function asResolution(raw: unknown): ModelStudioResolution {
  if (raw === '1K') return '1K'
  return '2K'
}

function asCount(raw: unknown, fromText?: number | null): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(
      MODEL_STUDIO_COUNT_MIN,
      Math.min(MODEL_STUDIO_COUNT_MAX, Math.trunc(raw)),
    )
  }
  if (typeof fromText === 'number' && Number.isFinite(fromText)) {
    return Math.max(
      MODEL_STUDIO_COUNT_MIN,
      Math.min(MODEL_STUDIO_COUNT_MAX, Math.trunc(fromText)),
    )
  }
  return MODEL_STUDIO_DEFAULT_COUNT
}

function asRegion(raw: unknown): ModelStudioRegion | undefined {
  if (raw === 'chinese' || raw === 'western') return raw
  return undefined
}

function pickOverride<T extends string>(
  raw: unknown,
  allowed: readonly T[],
): T | undefined {
  if (typeof raw !== 'string') return undefined
  return (allowed as readonly string[]).includes(raw)
    ? (raw as T)
    : undefined
}

/** Library row name. One still uses the typed name; a batch keeps it as a prefix. */
export function modelStudioLibraryName(
  userName: string | undefined,
  givenName: string,
  index: number,
  total: number,
): string {
  const given = givenName.trim() || `模特 ${index + 1}`
  const base = userName?.trim() ?? ''
  const raw = !base ? given : total <= 1 ? base : `${base} · ${given}`
  return raw.length > 128 ? raw.slice(0, 128) : raw
}

/** Catalog key for routing and 2.6 Sunburst cost tiers. The wire call uses Ext. */
export const MODEL_STUDIO_IMAGE_MODEL_KEY = 'gpt-image-2.6-sunburst' as const

/** APIMart GPT-Image-2.6 Ext. Sunburst is selected with `version`, not the model name. */
export const MODEL_STUDIO_WIRE_MODEL = 'gpt-image-2.6-ext' as const
export const MODEL_STUDIO_WIRE_VERSION = 'sunburst' as const

/** GPT-Image-2.6 resolution tokens are lowercase. */
export function modelStudioWireResolution(resolution: string): '1k' | '2k' | '4k' {
  const tier = resolution.trim().toLowerCase()
  if (tier === '1k' || tier === '4k') return tier
  return '2k'
}

export function modelStudioImageRequest(
  prompt: string,
  resolution: string,
): {
  model: typeof MODEL_STUDIO_WIRE_MODEL
  version: typeof MODEL_STUDIO_WIRE_VERSION
  prompt: string
  n: 1
  size: '2:3'
  resolution: '1k' | '2k' | '4k'
  quality: 'high'
} {
  return {
    model: MODEL_STUDIO_WIRE_MODEL,
    version: MODEL_STUDIO_WIRE_VERSION,
    prompt,
    n: 1,
    size: '2:3',
    resolution: modelStudioWireResolution(resolution),
    quality: 'high',
  }
}

/** Billable still count for product pricing. */
export function modelStudioBillableCount(input: unknown): number {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return MODEL_STUDIO_DEFAULT_COUNT
  }
  const o = input as Record<string, unknown>
  return asCount(o.count)
}

/**
 * Validate model-studio job input (create + worker).
 * Keeps raw userPrompt + explicit UI fields only — DeepSeek owns
 * description-vs-params conflict resolution (no local zh merge).
 */
export function parseModelStudioJobInput(raw: unknown): ModelStudioJobInput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('虚拟模特参数无效')
  }
  const o = raw as Record<string, unknown>
  if (o.feature != null && o.feature !== 'model-studio') {
    throw new Error('虚拟模特 feature 必须是 model-studio')
  }

  const userPromptRaw =
    typeof o.userPrompt === 'string'
      ? o.userPrompt
      : typeof o.prompt === 'string'
        ? o.prompt
        : typeof o.text === 'string'
          ? o.text
          : ''
  const userPrompt = userPromptRaw.trim()
  const countFromText = userPrompt
    ? parseModelStudioZhText(userPrompt).count
    : null

  const region = asRegion(o.region)
  const age = pickOverride(o.age, ['40s', '30s', 'early twenties'] as const)
  const hairStyle = pickOverride(o.hairStyle ?? o.hair_style, [
    'long',
    'short',
    'medium',
    'curly',
    'straight',
    'ponytail',
    'bun',
  ] as const)
  const hairColor = pickOverride(o.hairColor ?? o.hair_color, [
    'black',
    'brown',
    'blonde',
    'red',
    'grey',
  ] as const)
  const dressLength = pickOverride(o.dressLength ?? o.dress_length, [
    'mini',
    'midi',
    'maxi',
    'trousers',
  ] as const)
  const garment = pickOverride(o.garment, [
    'dress',
    'skirt',
    'blazer',
    'knit',
  ] as const)
  const color = pickOverride(o.color, [
    'black',
    'white',
    'ivory',
    'camel',
    'burgundy',
    'navy',
    'grey',
    'red',
    'green',
  ] as const)
  const body = pickOverride(o.body, ['slim', 'curvy', 'tall'] as const)
  const nameRaw = typeof o.name === 'string' ? o.name.trim() : ''
  const name = nameRaw ? nameRaw.slice(0, 128) : undefined
  const categoryId =
    typeof o.categoryId === 'string' && o.categoryId.trim()
      ? o.categoryId.trim()
      : null

  return {
    feature: 'model-studio',
    ...(name ? { name } : {}),
    categoryId,
    ...(userPrompt ? { userPrompt } : {}),
    ...(region ? { region } : {}),
    count: asCount(o.count, countFromText),
    resolution: asResolution(o.resolution),
    ...(age ? { age } : {}),
    ...(hairStyle ? { hairStyle } : {}),
    ...(hairColor ? { hairColor } : {}),
    ...(dressLength ? { dressLength } : {}),
    ...(garment ? { garment } : {}),
    ...(color ? { color } : {}),
    ...(body ? { body } : {}),
  }
}
