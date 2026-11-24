/**
 * Virtual model studio. DeepSeek writes the entire English image prompt.
 * The server passes the user's choices and does not add a face, a pose, or an outfit.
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

/**
 * A different number per still. Calls do not share a conversation.
 * The number is not a face, a pose, or an outfit.
 */
export function assignModelStudioVariations(
  count: number,
  random: () => number = Math.random,
): number[] {
  const start = 1000 + Math.floor(random() * 9000)
  return Array.from({ length: count }, (_, index) => start + index)
}

/**
 * DeepSeek messages for one still. The caller sends one request per image.
 * Visual decisions stay in DeepSeek's reply.
 */
export function buildModelStudioPromptWriterMessages(
  input: ModelStudioJobInput,
  variation: string | number = 1000,
): ModelStudioChatMessage[] {
  const userPrompt = input.userPrompt?.trim() ?? ''
  const ageLock =
    input.age === '40s'
      ? '年龄 is 四十岁以上. Follow that age.'
      : input.age === '30s'
        ? '年龄 is 三十岁. She is in her thirties. Do not make her elderly.'
        : '年龄 is 随机. She is young, early twenties. Do not write a woman in her thirties or forties.'
  const regionLock =
    input.region === 'chinese'
      ? '人种 is 中国面孔. She is East Asian. Follow a different ethnicity only when the user description explicitly names one.'
      : '人种 defaults to 欧美. She is a light-skinned European supermodel. Do not write a Black, African, or East Asian woman unless the user description explicitly names that ethnicity.'
  const hairLock = input.hairStyle
    ? '发型 is set in the structured fields. Keep that hair. Choose the color and the styling only where the user did not name them.'
    : '发型 is 随机. You choose the hair.'
  const bodyLock =
    input.body === 'curvy'
      ? '身材 is 丰满. Keep the nine-head proportion and the very narrow waist, then add a fuller bust and hip. The waist stays clearly smaller than both.'
      : input.body
        ? '身材 is set in the structured fields. Keep it, and keep the nine-head proportion and the very narrow waist.'
        : '身材 is 随机. She has a nine-head proportion and a very narrow waist.'
  const system = [
    'You write the entire English image prompt. The server sends that prompt on unchanged and adds no fixed sentences.',
    'Output plain text only. No JSON, no markdown fences, no labels, and no commentary.',
    'You decide the face, the hair, the body wording, the clothes, the shoes, and the jewelry. The server does not choose clothes. Invent a different outfit for this call. Do not repeat a plain top with a plain skirt. The camera is fixed. The stance rules are fixed, and the pose changes with the variation number. Write the camera and this call\'s pose into the prompt.',
    'The clothes have to show her figure through the cut, not by baring skin. The waist of the garment pulls in with her waist, so the waist stays the narrowest part of the figure. A long or covered garment is fine when the waist, the hip, and the length of the legs still read. A loose shape through the middle that erases the waist is wrong.',
    'Dress her as a fashion model in a lookbook. 高知女性 is her temperament, not a business wardrobe. Read the last digit of the variation number, and do not write that digit into the image prompt. Digits 0 to 6: fashion-model clothes, not a power-woman suit, not a floor-length coat, and not long trousers or a long skirt. Digits 7 and 8: long trousers or a long skirt are allowed. Digit 9: a tailored power-woman look is allowed, and only then. A long coat with wide trousers on any other digit is wrong.',
    'Both shoes stay fully visible on every digit: the upper, the heel, and the toe. The hem or the trouser cuff stops above the shoe. A pant leg that covers the shoe is wrong.',
    'Open the image prompt with her proportions, and repeat the waist and the legs once when you describe the body. Use positive words only. Leave average, ordinary, normal, and seven-head out of the image prompt. She is a nine-head runway supermodel: a small head, a long neck, slim sloping shoulders, a slim ribcage, and a very narrow waist that pulls in sharply and is clearly smaller than her hips. She has legs clearly longer than the torso, long from the hip to the knee and from the knee to the ankle, with a slim thigh, a narrow knee, a slender calf, and a fine ankle.',
    'The picture is one very tall young supermodel with 高知女性 temperament: striking, fashionable, calm, and aware of the camera. Real skin. She is not an ordinary pretty woman. The picture sells shoes.',
    'Stance rules, every call: both feet planted, not walking, both heels down, her face and eyes toward the lens, shoulders dropped, legs not crossed, not a stiff square stance. Change the pose with the number: the weight, how far she turns, and where her arms and hands rest. An even tens digit keeps both hands away from the waist. An odd tens digit lifts one arm. A hand in a pocket or a hand on the hip is allowed only for last digit 9.',
    'Fixed camera: level, at her eye height, full body on a white seamless, both shoes on the floor, soft even light. Not a low angle, not a high angle, not a tilted camera, and not a worm\'s-eye view.',
    ageLock,
    regionLock,
    hairLock,
    bodyLock,
    `Variation ${variation} is not a face. Use its last digit for the length of the clothes, and its tens digit for the arms. Do not write the number into the image prompt. Invent a specific woman for it.`,
    'PRIORITY: If the user description is non-empty, it is the primary source of truth.',
    'Structured fields only fill gaps the description does not specify.',
    'Never override an explicit detail in the user description when it conflicts with a structured field.',
    'If the user description is empty, invent the woman yourself.',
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
      '只输出这一张的英文提示词，不要 JSON。',
      input.age ? '年龄以结构化参数为准。' : '年龄是随机时按二十出头来写。',
      input.region === 'chinese'
        ? '人种按窗口里的中国面孔；只有用户描述另写了人种才改。'
        : input.region === 'western'
          ? '人种按窗口里的欧美面孔；只有用户描述另写了人种才改。'
          : '人种没有指定时写成欧美白人超模，不要写成黑人。',
      `区别码是${variation}。看末位决定衣服长短，看十位决定手的位置，不要把数字写进英文。末位 0 到 6：时装模特穿搭，不要女强人套装，不要及地长外套，也不要长裤或长裙。末位 7 和 8：可以穿长裤或长裙。末位 9：才可以是时尚女强人。十位是偶数时双手离开腰，十位是奇数时抬起一只手臂；只有末位 9 可以插袋或扶胯。脸、头发、衣服和鞋由你写，每次换一套。衣服不必露肤，但剪裁要体现出身材，腰、胯和腿的长度要看得出来。不管长短，鞋子都要完整露出来，裤脚停在鞋子上方，鞋面、鞋跟和鞋头不能被挡住。英文开头就用正面的话把比例写死，写身体时再写一遍腰和腿，不要把普通、平均、七头身写进英文：九头身超模，头小、脖子长、肩窄、肋骨细、腰很细而且明显比胯窄，腿比上身长，大腿瘦、膝盖窄、小腿细、脚踝细。衣服要在这根细腰上收进去，腰是全身最细的地方。站姿规则固定：两脚踩实、不迈步、鞋跟落地、眼睛对着镜头、腿不交叉。镜头固定为水平、平视、全身、白底、光线均匀。以描述为准。`,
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
