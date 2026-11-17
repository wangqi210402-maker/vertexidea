/**
 * Virtual model studio — DeepSeek writes English T2I cores;
 * server appends stable COMMON fragments before APIMart.
 */
import type { ModelStudioJobInput } from '@vertexidea/shared'

/** Essential common fragments (from model-studio prompt_common.json). */
export const MODEL_STUDIO_COMMON = {
  wardrobe_spec:
    'WARDROBE SPEC (highest priority): every outfit must be elegant, expensive-looking and figure-flattering - fine silk, satin, cashmere, fine-gauge knit or soft leather; slim or fitted silhouettes that follow the body and make the waist, bust and hip line clearly readable; feminine details such as thin straps, V neckline, open back, side slit, waist-cinching seam or a thin belt. STRICTLY AVOID oversized or boxy shapes, loose linen shirt over wide-leg trousers, shapeless tunics, heavy layering or anything that hides the figure.',
  camera:
    'CAMERA: full body head to toe; the model fills about 80% of the frame height, centred with even symmetric margins left and right and only a 10-12% margin below the soles; camera at about mid-thigh height, straight on and level; 85-105mm lens at f/8-f/11; soft but clearly DIRECTIONAL key light from the upper left at about 45 degrees; true-to-life neutral white balance, subtle film grain, high-end editorial finish. The frame contains only the model and the seamless backdrop — no studio equipment visible.',
  skin: 'SKIN - cinematic real-human texture: clearly visible natural pores, fine expression lines, matte dry finish with only a faint sheen on the nose bridge and cheekbones; absolutely no acne, moles, freckles, plastic or airbrushed skin.',
  realism:
    'REAL HUMAN PRESENCE: natural facial and body asymmetry, believable weight on one supporting leg, anatomically correct joints, living expression with eyes locked on the lens; a strong hourglass silhouette with a defined waist, flat stomach and very long legs (crotch-to-floor about 55-56 percent of height), slim arms and slim ankles.',
  bg_white:
    'BACKGROUND: a SOLID PURE WHITE seamless studio background - clean #FFFFFF with NO grey cast, NO gradient, NO vignette, NO visible wall or floor line; only a very faint soft contact shadow under the soles.',
  avoid:
    'STRICTLY AVOID: empty hollow eyes, stiff frozen expression, floating limbs, plastic or ceramic skin, CGI, 3D render, text, watermark, logo, grey or coloured backdrop, studio equipment in frame, cropped feet, extra or deformed toes.',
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

/** Append product-stable studio constraints after DeepSeek core text. */
export function appendModelStudioCommon(core: string): string {
  const body = core.trim()
  if (!body) throw new Error('虚拟模特提示词为空')
  return [
    body,
    MODEL_STUDIO_COMMON.wardrobe_spec,
    MODEL_STUDIO_COMMON.camera,
    MODEL_STUDIO_COMMON.skin,
    MODEL_STUDIO_COMMON.realism,
    MODEL_STUDIO_COMMON.bg_white,
    MODEL_STUDIO_COMMON.avoid,
  ].join(' ')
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
): ModelStudioChatMessage[] {
  const count = input.count
  const userPrompt = input.userPrompt?.trim() ?? ''
  const system = [
    'You write English text-to-image prompts for a photorealistic female fashion lookbook on a pure white studio backdrop.',
    'Output MUST be a single JSON object only (no markdown fences, no commentary):',
    '{"stills":[{"prompt":"...","label":"...","poseName":"..."}]}',
    `The stills array MUST contain exactly ${count} items.`,
    'Each item is an identity card, not a finished prompt. Use exactly these keys:',
    '{"label":"林晚","poseName":"重心在左","face":"...","hair":"...","wardrobe":"...","pose":"..."}',
    'face, hair, wardrobe, and pose are English and concrete. Do not write a generic "beautiful young woman".',
    'face MUST name face shape, eye shape, nose, lips, and skin undertone. These four cards are what the image model sees first.',
    count > 1
      ? 'Each card is a DIFFERENT woman. face and wardrobe must not match any other card. Do not reuse bone structure, eye shape, nose, lip shape, or the same garment and color. A viewer must tell them apart with the face covered.'
      : 'Write one specific woman, not a generic average face.',
    'Every card MUST obey the user description and every structured field that is not 随机.',
    'A field marked 随机 must not collapse to the same choice on every card: vary face, hair color, wardrobe color, and expression across the set.',
    'Locked fields stay locked. If hair is 长发, every woman has long hair, but the color, parting, and texture still differ.',
    'pose differs in weight, hands, and shoulder line. Pose is not how you make them different people.',
    'Do NOT include CAMERA / SKIN / BACKGROUND / AVOID boilerplate — the server appends those.',
    'label: a distinct Chinese given name of 2 to 4 characters, such as 林晚. It is her name, not a description of her face. Every still must use a different label.',
    'poseName: short Chinese pose name.',
    'PRIORITY: If the user description is non-empty, it is the primary source of truth.',
    'Structured fields only fill gaps the description does not specify, or gently reinforce it.',
    'Never override an explicit detail in the user description when it conflicts with a structured field.',
    'If the user description is empty, invent a coherent model from the structured fields; randomize any unspecified dimension, differently for each still.',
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
  ].join('\n')

  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ]
}

function stripJsonFence(raw: string): string {
  const t = raw.trim()
  const fenced = t.match(/^```(?:json)?\s*([\s\S]*?)```$/i)
  return (fenced?.[1] ?? t).trim()
}

type StillDraft = ModelStudioBuiltPrompt & {
  face?: string
  wardrobe?: string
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
  face: string
  hair: string
  wardrobe: string
  pose: string
}): string {
  return [
    `MODEL: ${card.face}.`,
    `HAIR: ${card.hair}.`,
    `WARDROBE: ${card.wardrobe}.`,
    `POSE: ${card.pose}.`,
  ].join(' ')
}

function asStill(raw: unknown): StillDraft | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  const label = textField(o, 'label') || '虚拟模特'
  const poseName = textField(o, 'poseName') || '棚拍姿势'
  const face = textField(o, 'face')
  const hair = textField(o, 'hair')
  const wardrobe = textField(o, 'wardrobe')
  const pose = textField(o, 'pose')
  if (face && hair && wardrobe && pose) {
    return {
      prompt: composeIdentityPrompt({ face, hair, wardrobe, pose }),
      label,
      poseName,
      face,
      wardrobe,
    }
  }
  const prompt = textField(o, 'prompt')
  if (!prompt) return null
  return { prompt, label, poseName }
}

function nameKey(value: string): string {
  return value.replace(/\s+/g, '').trim().toLowerCase()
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
): ModelStudioBuiltPrompt[] {
  if (!Number.isFinite(count) || count < 1) {
    throw new Error('虚拟模特张数无效')
  }
  const text = stripJsonFence(raw)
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
  if (count > 1) {
    assertDistinct(
      picked.map((still) => still.label),
      'DeepSeek 返回了重复的名字',
      nameKey,
    )
  }
  if (count > 1 && picked.every((still) => still.face && still.wardrobe)) {
    assertDistinct(
      picked.map((still) => still.face ?? ''),
      'DeepSeek 返回了相同的脸',
    )
    assertDistinct(
      picked.map((still) => still.wardrobe ?? ''),
      'DeepSeek 返回了相同的衣服',
    )
  }
  return picked.map(({ prompt, label, poseName }) => ({
    prompt,
    label,
    poseName,
  }))
}
