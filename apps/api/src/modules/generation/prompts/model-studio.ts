/**
 * Virtual model studio — DeepSeek writes the full English image prompt.
 * The server sends that prompt on unchanged.
 */
import type { ModelStudioJobInput } from '@vertexidea/shared'
import { assignModelStudioNames } from './model-studio-names.js'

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

export type ModelStudioPoseSlot = {
  poseName: string
  instruction: string
}

const MODEL_STUDIO_POSES: readonly ModelStudioPoseSlot[] = [
  {
    poseName: '正面插袋',
    instruction:
      'standing almost front, one hand in a pocket, the other arm down, both feet flat',
  },
  {
    poseName: '正面自然站立',
    instruction:
      'standing front, both arms relaxed at her sides, both feet flat, one foot a short step ahead but still planted',
  },
  {
    poseName: '微侧扶胯',
    instruction:
      'a slight three-quarter, one hand on the hip with a soft elbow, the other arm down, weight on one leg, the front knee soft, both heels down',
  },
  {
    poseName: '微侧垂手',
    instruction:
      'a slight three-quarter, both arms down, hands just away from the thighs, both feet flat',
  },
]

/** One pose per still. Calls do not see each other's prompts. */
export function assignModelStudioPoses(
  count: number,
  random: () => number = Math.random,
): ModelStudioPoseSlot[] {
  const size = MODEL_STUDIO_POSES.length
  const start = Math.floor(random() * size) % size
  return Array.from({ length: count }, (_, index) => {
    return MODEL_STUDIO_POSES[(start + index) % size]!
  })
}

/**
 * DeepSeek messages for one still. The caller sends one request per image.
 */
export function buildModelStudioPromptWriterMessages(
  input: ModelStudioJobInput,
  pose: ModelStudioPoseSlot = MODEL_STUDIO_POSES[0]!,
): ModelStudioChatMessage[] {
  const userPrompt = input.userPrompt?.trim() ?? ''
  const ageLock =
    input.age === '40s'
      ? '年龄 is 四十岁以上. Follow that age. Keep the straight catalog camera and the leg proportion.'
      : input.age === '30s'
        ? '年龄 is 三十岁. She is in her thirties, still a fashion model. Do not make her elderly.'
        : '年龄 is 随机 or 二十出头. She is young, early twenties. Fresh skin, no forehead lines, no settled or middle-aged face. Do not write a woman in her thirties or forties.'
  const regionLock =
    input.region === 'chinese'
      ? '人种 is 中国面孔. She is East Asian, with Chinese features. Follow a different ethnicity only when the user description explicitly names one.'
      : '人种 defaults to 欧美. She is a light-skinned European fashion model, with European features, like a Western lookbook. Do not write a Black, African, or East Asian woman unless the user description explicitly names that ethnicity.'
  const system = [
    'You write one English image prompt. The server sends that prompt on unchanged and adds no fixed sentences.',
    'Output plain text only. No JSON, no markdown fences, no labels, and no commentary.',
    'The prompt is flowing English. Do not use HAIR / WARDROBE / CAMERA labels. Do not leave the character, body, or studio for the server to add.',
    'She is a real model from a luxury fashion lookbook: young, calm, and photographed, with 高知女性 stillness. Real skin texture, a faint shadow on the floor. Not a beauty-filter face, not plastic skin, and not a stock photo.',
    ageLock,
    regionLock,
    'The face stays a fashion-model face. Write a narrow face, a long neck, calm closed mouth, chin level. Her eyes meet the lens as if a photographer just said her name. Not a blank passport stare, not a round face, not full cheeks, and not a beauty-influencer face. Do not copy one stock eye shape.',
    'Body proportion is the lookbook in the reference: a small head, a long neck, narrow shoulders, a natural fashion-model torso, and long elegant legs. This picture sells shoes, so the leg and the whole shoe stay easy to read. The joints look real. Never a 1:1 everyday body and never short legs. Do not stretch her into a cartoon, do not put the hip above the midpoint, and do not write the legs as twice the torso.',
    'When 身材 is 丰满, keep the long elegant legs and only then add a fuller bust and hip.',
    'When 发型 is 随机, her hair is worn down, long, loose, and a little undone, with a soft wave framing the face. Not a salon blowout, not a tight bun, and not slicked back. Choose one color for this still.',
    'The server does not choose clothes, shoes, hair ornaments, or jewelry. Invent the outfit for this still. The register is quiet contemporary fashion in ivory, sand, taupe, black, bronze, or chocolate, with one real design: sheer, lace, sequin, velvet, a peplum, a full sleeve, or a slit. Not black office trousers, not a pretty blouse with plain pants, not a costume, not loafers, and not ballet flats. Shoes are delicate pointed slingbacks or pumps. A skirt may end above the knee. Longer clothes are fine when the leg line and the whole shoe still read.',
    'If the user description names a garment, a hair ornament, or a piece of jewelry, follow that and invent the rest.',
    'The camera matches a straight fashion-catalog still. It is level, at her eye height, full body centered on a white seamless, with both shoes on the floor. Light is soft and even. Not a low angle, not a high angle, not a tilted camera, not a side-lit editorial, and not a worm\'s-eye view.',
    'The pose is a still catalog stance, both feet planted, and it has camera presence. Her body turns a little, her face stays toward the lens, and her shoulders are relaxed. If a hand rests on the hip, the elbow is soft, not a stiff triangle. She is not walking, not mid-step, and her legs are not crossed. One knee may soften, but the heel stays down. Name both feet and both hands. Do not twist the torso, do not lift a heel, do not put a hand under the jaw or in the hair, and do not look back over the shoulder.',
    `Use this pose and no other: ${pose.instruction}. Both shoes stay visible. Never a side profile and never turned away.`,
    'Write one specific woman.',
    'Every prompt MUST obey the user description and every structured field that is not 随机.',
    '年龄 marked 随机 means early twenties on this still. 身材 marked 随机 still uses the fashion-model proportion. 人种 marked 随机 means a European model on this still, unless the user description names an ethnicity. 发型 marked 随机 means hair worn down. Choose one color and texture for this still.',
    'Locked fields stay locked. If hair is 长发, this woman has long hair. Color, parting, and texture are still yours to choose.',
    'Order inside the prompt: expression and gaze, then the pose sentence, then the proportion, then clothes and hair, then the studio. Also say in your own words: a pure white seamless studio, full body, both shoes flat on the floor and visible from toe to heel, camera level, she looks into the lens. Vary the wording. Do not drop these.',
    'PRIORITY: If the user description is non-empty, it is the primary source of truth.',
    'Structured fields only fill gaps the description does not specify, or gently reinforce it.',
    'Never override an explicit detail in the user description when it conflicts with a structured field.',
    'If the user description is empty, invent the clothes, shoes, hair, hair ornament, and jewelry yourself. Use only the pose given for this still.',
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
    '',
    [
      '姓名由服务端指定。只输出这一张的英文提示词，不要 JSON。',
      input.age
        ? '年龄以结构化参数为准。'
        : '年龄是随机时按二十出头来写，不要写成三十岁或四十岁。',
      input.region === 'chinese'
        ? '人种按窗口里的中国面孔；只有用户描述另写了人种才改。'
        : input.region === 'western'
          ? '人种按窗口里的欧美面孔；只有用户描述另写了人种才改。'
          : '人种没有在窗口或用户描述里指定时，写成欧美白人模特，不要写成黑人。',
      '姿势站定，两只脚都踩在地上，不要迈步，不要交叉腿。身体轻微侧一点，脸和眼睛对着镜头，肩放松。扶胯时手肘是松的，不要支成一个僵硬的三角形。机位水平、全身、光线均匀。',
      '身材按时装模特来：头小、脖子长、腿修长，关节自然。不要把腰拉到画面中线以上，也不要把腿写成躯干的两倍。长发松松披着。衣服用米白、沙色、黑、青铜、巧克力，要有设计，不要黑西裤配上衣的上班套装。鞋是精致的尖头露跟，整只鞋露出来。',
      '必须是纯文本，不要 JSON。',
      `这一张的姿势是${pose.poseName}。`,
      '不要输出服装清单。这一张的服装、鞋、发饰、首饰由你自己写。',
    ].join(''),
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
 * One still comes back as plain text. A leftover JSON object with `prompt` is unwrapped.
 */
export function parseModelStudioPlainPrompt(raw: string): string {
  let text = raw.trim()
  const fenced = text.match(/^```(?:json|text)?\s*([\s\S]*?)```$/i)
  if (fenced?.[1]) text = fenced[1].trim()
  if (text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text) as { prompt?: unknown }
      if (typeof parsed.prompt === 'string' && parsed.prompt.trim()) {
        return parsed.prompt.trim()
      }
    } catch {
      // The model wrote prose that happens to start with a brace.
    }
  }
  if (!text) throw new Error('DeepSeek 虚拟模特提示词为空')
  return text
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
