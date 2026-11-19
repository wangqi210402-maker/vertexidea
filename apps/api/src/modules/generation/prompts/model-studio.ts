/**
 * Virtual model studio — DeepSeek writes the full English image prompt.
 * The server sends that prompt on unchanged.
 */
import type { ModelStudioJobInput } from '@vertexidea/shared'
import { assignModelStudioNames } from './model-studio-names.js'
import type { ModelStudioLook } from './model-studio-looks.js'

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
    'You write the complete English prompt for a photorealistic image model. The server sends your prompt unchanged and adds no fixed sentences.',
    'Output MUST be a single JSON object only (no markdown fences, no commentary). Use this shape and no other:',
    '{"stills":[{"label":"1","poseName":"正面站立","prompt":"..."}]}',
    `The stills array MUST contain exactly ${count} items.`,
    'prompt is the entire image prompt, written as flowing English. Do not use HAIR / WARDROBE / CAMERA labels. Do not leave the character, body, or studio for the server to add.',
    'Each woman reads as 高知女性: intellectual, cultured, and composed, like an editor, architect, researcher, or university lecturer. Quiet, thoughtful, minimal makeup. Not a commercial glamour model, not an influencer, and not a teen idol. Say this in fresh wording on every still. Do not copy one stock sentence.',
    'Do NOT lock the face. No eyes, nose, lips, cheeks, jaw, cheekbones, or facial bone structure, so each woman stays different. You may say she looks calm and attentive.',
    'Hair in the prompt is polished and understated: a clean part, a low finished wave, or a neat shape. Not big glamorous volume and not unkempt.',
    'Clothes in the prompt are tailored and literary. Not clubwear, not a corset, not lingerie, and not a costume.',
    'The pose in the prompt is poised and quiet. Not a runway strut and not a cute pose.',
    'Default body, when 身材 is 随机, 苗条, or 高挑: write a very tall, very thin woman. Narrow shoulders, a short upper body, very long legs, a small bust, a flat waist, little softness at the hip. The hip sits above the midpoint of the full figure. The legs take most of the height. Never a 50/50 torso-and-leg split and never a long torso. Not an average everyday body and not full.',
    'Even when 身材 is 丰满, keep the very long legs and the short upper body. Never a 50/50 split. Only then add a fuller bust and hip.',
    'wardrobe, shoes, hair color, and accessories follow the random draw for that still. Write those details into that prompt. Do not fall back to one default outfit.',
    'Keep the campaign constraints: waist and legs readable, shoes fully visible. Never long trousers that cover the shoe, jeans, a floor-length coat, or a plain solid-color dress, unless the user description explicitly asks.',
    'If the user description names a garment or an accessory, follow the description for that part and keep the draw for the rest.',
    'Each prompt uses a different pose and a different camera. Choose one and do not repeat it: standing relaxed with arms down; one hand on the hip and weight on one leg, a slight three-quarter; one hand in a pocket; a slow step toward the camera with one foot forward. She stays readable from the front. Never a side profile and never turned away. Both shoes stay visible.',
    count > 1
      ? 'Each prompt is a DIFFERENT woman. Tell them apart by hair, wardrobe color, and shoe design. Do not reuse the same garment or the same shoe.'
      : 'Write one specific look, not a generic outfit.',
    'Every prompt MUST obey the user description and every structured field that is not 随机.',
    'A field marked 随机 must not collapse to the same choice on every prompt. Hair color, wardrobe, shoes, and accessories follow that still\'s draw.',
    'Locked fields stay locked. If hair is 长发, every woman has long hair, but the color, parting, and texture still differ.',
    'poseName names that pose. Every poseName is different. Pose is not how you make them different people.',
    'Inside every prompt, also say in your own words: a pure white seamless studio, full body, both shoes visible from toe to heel, seen from the front or a slight three-quarter, not a side profile and not turned away. Vary the wording. Do not drop these.',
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

function asStill(raw: unknown): StillDraft | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  const label = textField(o, 'label') || '虚拟模特'
  const poseName = textField(o, 'poseName') || '棚拍姿势'
  const hair = textField(o, 'hair')
  const wardrobe = textField(o, 'wardrobe')
  const shoes = textField(o, 'shoes')
  const pose = textField(o, 'pose')
  const prompt = textField(o, 'prompt')
  if (prompt) {
    return { prompt, label, poseName, hair, wardrobe, shoes, pose }
  }
  if (hair && wardrobe && shoes && pose) {
    return {
      prompt: [
        `HAIR: ${hair}.`,
        `WARDROBE: ${wardrobe}.`,
        `SHOES: ${shoes}.`,
        `POSE: ${pose}.`,
      ].join(' '),
      label,
      poseName,
      hair,
      wardrobe,
      shoes,
      pose,
    }
  }
  return null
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
