/**
 * Virtual model studio — DeepSeek writes English T2I cores;
 * server appends stable COMMON fragments before APIMart.
 */
import type {
  ModelStudioBody,
  ModelStudioJobInput,
  ModelStudioRegion,
} from '@vertexidea/shared'
import { assignModelStudioNames } from './model-studio-names.js'
import type { ModelStudioLook } from './model-studio-looks.js'

/** Essential common fragments (from model-studio prompt_common.json). */
export const MODEL_STUDIO_COMMON = {
  wardrobe_spec:
    'WARDROBE SPEC (highest priority): keep the outfit named above — the same cut, color, and texture. Do not replace it with a different garment. It stays a designed fashion look for a shoe campaign, never a plain solid-color sheath. Waist and legs stay readable, and both shoes stay fully visible. STRICTLY AVOID a plain solid dress with no design detail, long trousers that cover the shoe, wide-leg pants to the floor, jeans, floor-length coats, and shapeless oversized clothes.',
  shoes:
    'SHOES (the product): keep the pair named above. Both shoes fully visible from toe to heel, bare ankles, no fabric touching the shoe.',
  camera:
    'CAMERA: follow the POSE above. Full body, both shoes in frame, white seamless studio. The camera may be straight on, or a slight three-quarter, and the model may stand, shift her weight, or take a step. Keep her readable from the front. Not a side profile and not turned away. Soft directional light, neutral white balance, high-end editorial finish. No studio equipment in frame.',
  skin: 'SKIN - cinematic real-human texture: clearly visible natural pores, matte dry finish; absolutely no acne, moles, freckles, plastic or airbrushed skin.',
  realism:
    'REAL HUMAN PRESENCE: anatomically correct joints, a living expression, eyes toward the lens. The stance matches the POSE: standing, a hand on the hip, a hand in a pocket, or a step.',
  lean:
    'FRAME: seen from the front, slim fashion proportions: very long legs, a narrow defined waist, a small bust, a light ribcage. Not a full bust, not an hourglass, not a thick waist, not short legs.',
  bg_white:
    'BACKGROUND: a SOLID PURE WHITE seamless studio background - clean #FFFFFF with NO grey cast, NO gradient, NO vignette, NO visible wall or floor line; only a very faint soft contact shadow under the soles.',
  avoid:
    'STRICTLY AVOID: a side profile, a back view, the same locked square stance on every picture, empty hollow eyes, stiff frozen expression, floating limbs, plastic or ceramic skin, CGI, 3D render, text, watermark, logo, grey or coloured backdrop, studio equipment in frame, cropped feet, extra or deformed toes.',
} as const

export type ModelStudioBuiltPrompt = {
  prompt: string
  label: string
  poseName: string
}

export type ModelStudioChatMessage = {
  role: 'system' | 'user'
  content: string
}

const REGION_ZH: Record<string, string> = {
  chinese: '中国面孔',
  western: '欧美面孔',
}
const AGE_ZH: Record<string, string> = {
  '40s': '四十岁以上',
  '30s': '三十岁',
  'early twenties': '二十出头',
}
const HAIR_ZH: Record<string, string> = {
  long: '长发',
  short: '短发',
  medium: '中长发',
  curly: '卷发',
  straight: '直发',
  ponytail: '马尾',
  bun: '盘发',
}
const BODY_ZH: Record<string, string> = {
  slim: '苗条',
  curvy: '丰满',
  tall: '高挑',
}

const SUPERMODEL_LEAD =
  'A fashion campaign model: tall and slim, very long legs, a narrow defined waist, a small bust, a light torso. The figure is lean and elegant, not full and not hourglass. She faces the camera, and her stance may stand, shift, or step.'

const CURVY_LEAD =
  'A tall fashion model facing the camera, with a fuller bust and hip, waist and legs visible, not hidden in loose clothes. Her stance may stand, shift, or step.'

/** Body line the image model reads first. 丰满 keeps a fuller fashion figure. */
export function modelStudioLead(body?: ModelStudioBody | null): string {
  return body === 'curvy' ? CURVY_LEAD : SUPERMODEL_LEAD
}

/** Append product-stable studio constraints after DeepSeek core text. */
function originLine(region?: ModelStudioRegion | null): string | null {
  if (region === 'chinese') return 'ORIGIN: East Asian.'
  if (region === 'western') return 'ORIGIN: European.'
  return null
}

export function appendModelStudioCommon(
  core: string,
  body?: ModelStudioBody | null,
  region?: ModelStudioRegion | null,
): string {
  const text = core.trim()
  if (!text) throw new Error('虚拟模特提示词为空')
  return [
    modelStudioLead(body),
    originLine(region),
    text,
    MODEL_STUDIO_COMMON.wardrobe_spec,
    MODEL_STUDIO_COMMON.shoes,
    MODEL_STUDIO_COMMON.camera,
    MODEL_STUDIO_COMMON.skin,
    MODEL_STUDIO_COMMON.realism,
    ...(body === 'curvy' ? [] : [MODEL_STUDIO_COMMON.lean]),
    MODEL_STUDIO_COMMON.bg_white,
    MODEL_STUDIO_COMMON.avoid,
  ]
    .filter((part): part is string => Boolean(part))
    .join(' ')
}

function paramLine(
  label: string,
  value: string | undefined,
  map?: Record<string, string>,
): string {
  if (!value) return `${label}: 随机`
  return `${label}: ${map?.[value] ?? value}`
}

/**
 * DeepSeek messages: user Chinese description is primary;
 * structured UI fields are secondary hints.
 */
export function buildModelStudioPromptWriterMessages(
  input: ModelStudioJobInput,
  looks: readonly ModelStudioLook[] = [],
): ModelStudioChatMessage[] {
  const count = input.count
  const userPrompt = input.userPrompt?.trim() ?? ''
  const system = [
    'You write English text-to-image prompts for a photorealistic female fashion lookbook on a pure white studio backdrop.',
    'Output MUST be a single JSON object only (no markdown fences, no commentary). Use this shape and no other:',
    '{"stills":[{"label":"1","poseName":"正面站立","hair":"...","wardrobe":"...","shoes":"...","pose":"..."}]}',
    `The stills array MUST contain exactly ${count} items.`,
    'Each item is an identity card. Use exactly those keys. Do not add a prompt field.',
    'Do NOT describe the face. No eyes, nose, lips, cheeks, jaw, cheekbones, or facial bone structure. The image model chooses the face.',
    'hair, wardrobe, shoes, and pose are English and concrete.',
    'hair is styled for a campaign: soft waves or a finished salon shape, not flat and not unkempt.',
    'Default body, when 身材 is 随机, 苗条, or 高挑: a slim fashion figure seen from the front. Tall, very long legs, a narrow defined waist, a small bust. Not full and not hourglass. Do not describe her face.',
    'Only when 身材 is 丰满, use a fuller bust and hip, still facing the camera. Still do not describe the face.',
    'wardrobe, shoes, hair color, and accessories follow the random draw for that still. Write those details into the card. Do not fall back to one default outfit.',
    'Keep the campaign constraints: waist and legs readable, shoes fully visible. Never long trousers that cover the shoe, jeans, a floor-length coat, or a plain solid-color dress, unless the user description explicitly asks.',
    'If the user description names a garment or an accessory, follow the description for that part and keep the draw for the rest.',
    'Each card uses a different pose and a different camera. Choose one and do not repeat it: standing relaxed with arms down; one hand on the hip and weight on one leg, a slight three-quarter; one hand in a pocket; a slow step toward the camera with one foot forward. She stays readable from the front. Never a side profile and never turned away. Both shoes stay visible.',
    count > 1
      ? 'Each card is a DIFFERENT woman. Tell them apart by hair, wardrobe color, and shoe design. Do not reuse the same garment or the same shoe.'
      : 'Write one specific look, not a generic outfit.',
    'Every card MUST obey the user description and every structured field that is not 随机.',
    'A field marked 随机 must not collapse to the same choice on every card. Hair color, wardrobe, shoes, and accessories follow that still\'s draw.',
    'Locked fields stay locked. If hair is 长发, every woman has long hair, but the color, parting, and texture still differ.',
    'poseName names that pose. Every poseName is different. Pose is not how you make them different people.',
    'Do NOT include CAMERA / SKIN / BACKGROUND / AVOID boilerplate — the server appends those.',
    'label: a short placeholder such as 1, 2, 3. The server assigns the library name. Do not invent a personal name.',
    'poseName: short Chinese pose name.',
    'PRIORITY: If the user description is non-empty, it is the primary source of truth.',
    'Structured fields only fill gaps the description does not specify, or gently reinforce it.',
    'Never override an explicit detail in the user description when it conflicts with a structured field.',
    'If the user description is empty, follow the random draw for wardrobe, shoes, hair color, and accessories. Invent the pose only, differently for each still.',
  ].join('\n')

  const user = [
    '【用户描述】（可为空；非空时以描述为主）',
    userPrompt || '（无）',
    '',
    '【结构化参数】（描述未覆盖的维度才采用；冲突时服从用户描述）',
    paramLine('人种', input.region, REGION_ZH),
    paramLine('年龄', input.age, AGE_ZH),
    paramLine('发型', input.hairStyle, HAIR_ZH),
    paramLine('身材', input.body, BODY_ZH),
    `张数: ${count}`,
    '',
    '【本批随机】姓名由服务端指定。下面每条是该位的服装、鞋、发色和饰品，按此写，不要改成同一套默认款。',
    ...looks.map(
      (look, index) =>
        `${index + 1}. wardrobe: ${look.wardrobe}. shoes: ${look.shoes}. hair: ${look.hair}. accessory: ${look.accessory}.`,
    ),
  ].join('\n')

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ]
}

/** Pull the first JSON object or array out of a fenced or narrated reply. */
function extractJson(raw: string): string {
  const trimmed = raw.trim()
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const body = (fenced?.[1] ?? trimmed).trim()
  const start = body.search(/[{[]/)
  if (start < 0) return body
  const stack: string[] = []
  let inString = false
  let escaped = false
  for (let i = start; i < body.length; i++) {
    const ch = body[i]!
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') {
      inString = true
      continue
    }
    if (ch === '{' || ch === '[') {
      stack.push(ch === '{' ? '}' : ']')
      continue
    }
    if (ch !== '}' && ch !== ']') continue
    if (stack.pop() !== ch) return body.slice(start).trim()
    if (stack.length === 0) return body.slice(start, i + 1)
  }
  return body.slice(start).trim()
}

type StillDraft = ModelStudioBuiltPrompt & {
  hair?: string
  wardrobe?: string
  shoes?: string
  pose?: string
}

function textField(o: Record<string, unknown>, key: string): string {
  const value = o[key]
  return typeof value === 'string' ? value.trim() : ''
}

function identityKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/\b(a|an|the|with|and)\b/g, ' ')
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function composeIdentityPrompt(card: {
  hair: string
  wardrobe: string
  shoes: string
  pose: string
}): string {
  return [
    `HAIR: ${card.hair}.`,
    `WARDROBE: ${card.wardrobe}.`,
    `SHOES: ${card.shoes}.`,
    `POSE: ${card.pose}.`,
  ].join(' ')
}

function asStill(raw: unknown): StillDraft | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  const label = textField(o, 'label') || '虚拟模特'
  const poseName = textField(o, 'poseName') || '棚拍姿势'
  const hair = textField(o, 'hair')
  const wardrobe = textField(o, 'wardrobe')
  const shoes = textField(o, 'shoes')
  const pose = textField(o, 'pose')
  if (hair && wardrobe && shoes && pose) {
    return {
      prompt: composeIdentityPrompt({ hair, wardrobe, shoes, pose }),
      label,
      poseName,
      hair,
      wardrobe,
      shoes,
      pose,
    }
  }
  const prompt = textField(o, 'prompt')
  if (!prompt) return null
  return { prompt, label, poseName }
}

function assertDistinct(
  values: string[],
  message: string,
  keyOf: (value: string) => string = identityKey,
): void {
  const seen = new Set<string>()
  for (const value of values) {
    const key = keyOf(value)
    if (!key || seen.has(key)) throw new Error(message)
    seen.add(key)
  }
}

/**
 * Parse DeepSeek writer output into exactly `count` still cores.
 * Accepts `{ stills: [...] }`, a bare array, or a single still object.
 */
export function parseModelStudioWriterResponse(
  raw: string,
  count: number,
  random: () => number = Math.random,
): ModelStudioBuiltPrompt[] {
  if (!Number.isFinite(count) || count < 1) {
    throw new Error('虚拟模特张数无效')
  }
  const text = extractJson(raw)
  if (!text) throw new Error('DeepSeek 未返回虚拟模特提示词')

  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('DeepSeek 虚拟模特提示词不是合法 JSON')
  }

  let rows: unknown[] = []
  if (Array.isArray(parsed)) {
    rows = parsed
  } else if (parsed && typeof parsed === 'object') {
    const o = parsed as Record<string, unknown>
    if (Array.isArray(o.stills)) rows = o.stills
    else if (Array.isArray(o.prompts)) rows = o.prompts
    else {
      const one = asStill(parsed)
      if (one) rows = [one]
    }
  }

  const stills = rows
    .map(asStill)
    .filter((s): s is StillDraft => s != null)

  if (stills.length < count) {
    throw new Error(
      `DeepSeek 只返回了 ${stills.length} 位模特，需要 ${count} 位且彼此不同`,
    )
  }

  const picked = stills.slice(0, count)
  assertDistinct(
    picked.map((still) => still.prompt),
    'DeepSeek 返回了重复的模特描述',
  )
  if (
    count > 1 &&
    picked.every((still) => still.hair && still.wardrobe && still.shoes)
  ) {
    assertDistinct(
      picked.map((still) => still.hair ?? ''),
      'DeepSeek 返回了相同的发型',
    )
    assertDistinct(
      picked.map((still) => still.wardrobe ?? ''),
      'DeepSeek 返回了相同的衣服',
    )
    assertDistinct(
      picked.map((still) => still.shoes ?? ''),
      'DeepSeek 返回了相同的鞋',
    )
    if (picked.every((still) => still.pose)) {
      assertDistinct(
        picked.map((still) => still.pose ?? ''),
        'DeepSeek 返回了相同的姿势',
      )
    }
  }
  const names = assignModelStudioNames(picked.length, random)
  return picked.map(({ prompt, poseName }, index) => ({
    prompt,
    label: names[index] ?? `模特 ${index + 1}`,
    poseName,
  }))
}
