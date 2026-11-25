import type { ModelWhiteJobInput } from '@vertexidea/shared'
import type { WhiteBgDossier } from './white-bg.js'

/**
 * One still after DeepSeek has written the pose.
 * `id` is a queue slot (`stand-1`, `sit-1`), not a pose script.
 */
export type ModelWhiteStill = {
  id: string
  poseName: string
  prompt: string
}

export type ModelWhiteSeat = 'stool' | 'sofa'

export class ModelWhitePromptError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ModelWhitePromptError'
  }
}

export type ModelWhitePromptMessage = {
  role: 'system' | 'user'
  content: string
}

const CAMERA =
  'CAMERA: full body head to toe; the model fills about 85% of the frame height with only a small 12-15% margin below the soles, so both shoes sit in the lower quarter of the frame; camera at about knee height and level, the feet being the closest part of the body to the lens while the head is further away, so the shoes read noticeably larger through natural perspective, with no wide-angle distortion on the face and no steep top-down angle; 85mm lens at f/8-f/11 so the whole figure including every detail of the shoes is tack sharp; soft even studio beauty light with a clean catchlight, gentle natural contact shadow under the shoes; true-to-life colour; subtle fine film grain; high-end e-commerce lookbook finish.'

const SKIN =
  'SKIN (clean but real): a woman with naturally clear skin - absolutely no acne, no pimples, no moles, no freckles, no pigment spots, no scars, no marks, no redness patches - while keeping real texture: visible natural pores on nose, cheekbones and forehead, fine dynamic expression lines at the outer eye corners and under the eyes, soft nasolabial creases, natural tone variation (warmer pinker cheeks and nose tip, slightly deeper cooler jaw and neck), a thin natural sebum sheen only on forehead, nose bridge and upper cheekbones.'

const REALISM =
  'REAL PHOTOGRAPHY, NOT AI: natural facial asymmetry, eyebrows slightly different with one a little higher, eyes not identical, a few stray baby hairs and flyaway wisps at the hairline; believable anatomy with correct knees, ankles and toes; no doll face and no waxy plastic skin.'

const BACKGROUND =
  'BACKGROUND: pure white seamless #FFFFFF, completely empty except for the single seat when the pose is sitting, no gradient, no grey tint, clean crisp separation between the subject and the background with no halo and no soft edge.'

const AVOID =
  'STRICTLY AVOID: grey or coloured backdrop, a white cube or pedestal, any seat in a standing pose, any extra furniture beyond the one seat named in a sitting pose, wrong shoe colour or missing ornaments, different heel shape, cropped feet or shoes, shoes hidden by the hem, extra or deformed toes, plastic or airbrushed skin, CGI, 3D render, soft focus, motion blur, text, watermark, logo.'

/**
 * Seat for each sitting still. One round is a coin flip.
 * Two or more rounds that all landed on the same seat flip one, so the set is not a single seat.
 */
export function assignModelWhiteSeats(
  rounds: number,
  random: () => number = Math.random,
): ModelWhiteSeat[] {
  const count = Math.max(0, Math.min(4, Math.floor(rounds)))
  const seats: ModelWhiteSeat[] = []
  for (let index = 0; index < count; index += 1) {
    seats.push(random() < 0.5 ? 'stool' : 'sofa')
  }
  if (count >= 2 && seats.every((seat) => seat === seats[0])) {
    const flipAt = Math.min(count - 1, Math.floor(random() * count))
    const current = seats[flipAt]!
    seats[flipAt] = current === 'stool' ? 'sofa' : 'stool'
  }
  return seats
}

function shoeRange(productCount: number): string {
  const shoeEnd = 2 + productCount
  return productCount === 1 ? '图3' : `图3至图${shoeEnd}`
}

function garmentIndex(productCount: number): number {
  return 3 + productCount
}

/**
 * One DeepSeek call for the whole job.
 * Each pair is one round: a standing prompt and a sitting prompt.
 */
export function buildModelWhitePromptWriterMessages(args: {
  input: ModelWhiteJobInput
  dossier: WhiteBgDossier
  seats: readonly ModelWhiteSeat[]
}): ModelWhitePromptMessage[] {
  const productCount = args.input.productImageUrls.length
  const shoes = shoeRange(productCount)
  const garment = args.input.garmentImageUrl
    ? `图${garmentIndex(productCount)}是服装图。`
    : '没有服装图。衣服穿图2上原来的那套。'
  const hem = args.input.hemNote?.trim() || '无'
  const note = args.input.userPrompt?.trim() || '无'
  const seatLines = args.seats.map((seat, index) => {
    const word = seat === 'stool' ? 'stool' : 'sofa'
    return `第${index + 1}次坐姿座位 = ${word}。英文里必须出现单词 ${word}。不要改成另一种座位，不要写成白立方或白色方墩。`
  })
  const system = [
    '你在为白底电商鞋图写生图提示词。服务器把你写的英文交给生图模型，不再改姿势。',
    `这次要写 ${args.input.rounds} 对。每一对是一次出图：stand 是站姿，sit 是坐姿。`,
    '只输出一个 JSON 对象，不要 markdown，不要解释。',
    '{"pairs":[{"standName":"","stand":"","sitName":"","sit":""}]}',
    'pairs 的数量必须等于次数。',
    '每一段 stand 和 sit 都是完整英文提示词，大约 120 到 180 个英文单词。写明这一张的姿势、手脚、身体角度、机位、光线和纯白背景。',
    '站姿：白底，没有凳子、沙发、立方体或其他道具。棚拍摆姿，全身，脸和眼睛对着镜头，两只鞋都完整露出。不要跑、跳、蹲、背对镜头，不要用手挡住鞋。可以是迈步、侧身、正面打开、错步、重心偏一侧，或其他自然的时装摆姿。各次的身体角度、重心和手脚必须明显不同，不要复述同一句。',
    '坐姿：白底。座位只用这一次指定的那一种。stool 写成具体的凳子，sofa 写成沙发。腿的摆法各次不同，交叠、并拢、伸出、平放都可以。两只鞋都完整露出。除了这一件座位，不要别的道具。',
    `参考图顺序固定：图1只锁定脸。图2锁定身材。${shoes}是这双鞋。${garment}`,
    '不要改鞋的颜色、材质、鞋跟和装饰。颜色和结构用识图结果里的原文写进英文。',
    'standName 和 sitName 是 2 到 8 个汉字，给用户看这一张，不要编号，不要写英文。',
    '用户说明不能改脸、改鞋、改白底，也不能改这一次已经指定的座位。',
  ].join('\n')
  const user = [
    `次数：${args.input.rounds}`,
    `商品图张数：${productCount}`,
    `摆长说明：${hem}`,
    `用户说明：${note}`,
    '识图结果（鞋以这份为准）：',
    JSON.stringify({
      colorHex: args.dossier.colorHex,
      colorName: args.dossier.colorName,
      material: args.dossier.material,
      structure: args.dossier.structure,
    }),
    '每一对的坐姿座位已经抽好：',
    ...seatLines,
  ].join('\n')
  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ]
}

function extractJson(raw: string): string {
  const trimmed = raw.trim()
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const body = (fenced?.[1] ?? trimmed).trim()
  const start = body.search(/[{[]/)
  if (start < 0) {
    throw new ModelWhitePromptError('白底模特提示词不是 JSON')
  }
  const stack: string[] = []
  let inString = false
  let escaped = false
  for (let i = start; i < body.length; i += 1) {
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
    if (stack.pop() !== ch) {
      throw new ModelWhitePromptError('白底模特提示词 JSON 无法解析')
    }
    if (stack.length === 0) return body.slice(start, i + 1)
  }
  throw new ModelWhitePromptError('白底模特提示词 JSON 无法解析')
}

function textField(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

function poseName(raw: string, fallback: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim()
  if (!cleaned || /^p[12]-/i.test(cleaned)) return fallback
  return Array.from(cleaned).slice(0, 16).join('')
}

function normalized(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim()
}

function mentionsSeat(text: string, seat: ModelWhiteSeat): boolean {
  const lower = text.toLowerCase()
  if (seat === 'stool') return lower.includes('stool') || text.includes('凳')
  return (
    lower.includes('sofa') || lower.includes('couch') || text.includes('沙发')
  )
}

function pairList(parsed: unknown): unknown[] {
  if (Array.isArray(parsed)) return parsed
  if (!parsed || typeof parsed !== 'object') {
    throw new ModelWhitePromptError('白底模特提示词不是对象')
  }
  const record = parsed as Record<string, unknown>
  for (const key of ['pairs', 'rounds', 'items']) {
    if (Array.isArray(record[key])) return record[key] as unknown[]
  }
  if ('stand' in record || 'standing' in record || 'sit' in record) {
    return [parsed]
  }
  throw new ModelWhitePromptError('白底模特提示词里没有站姿和坐姿')
}

/**
 * Turn one DeepSeek reply into the stills for this job.
 * Standing slots come first, then sitting slots, matching the queue cards.
 */
export function buildModelWhiteStills(args: {
  raw: string
  rounds: number
  seats: readonly ModelWhiteSeat[]
  dossier: WhiteBgDossier
  productCount: number
  hasGarment: boolean
  hemNote?: string
  userPrompt?: string
}): ModelWhiteStill[] {
  if (args.seats.length !== args.rounds) {
    throw new ModelWhitePromptError('白底模特座位数量和次数不一致')
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(extractJson(args.raw))
  } catch (err) {
    if (err instanceof ModelWhitePromptError) throw err
    throw new ModelWhitePromptError('白底模特提示词 JSON 无法解析')
  }
  const pairs = pairList(parsed)
  if (pairs.length !== args.rounds) {
    throw new ModelWhitePromptError(
      `白底模特需要 ${args.rounds} 次，每次一段站姿和一段坐姿`,
    )
  }
  const stands: ModelWhiteStill[] = []
  const sits: ModelWhiteStill[] = []
  const seen = new Set<string>()
  pairs.forEach((pair, index) => {
    if (!pair || typeof pair !== 'object' || Array.isArray(pair)) {
      throw new ModelWhitePromptError('白底模特提示词里有一组成空')
    }
    const record = pair as Record<string, unknown>
    const round = index + 1
    const seat = args.seats[index]!
    const stand = textField(record, ['stand', 'standing', 'standPrompt'])
    const sit = textField(record, ['sit', 'sitting', 'sitPrompt'])
    if (stand.length < 60 || sit.length < 60) {
      throw new ModelWhitePromptError('白底模特站姿或坐姿提示词太短')
    }
    if (!mentionsSeat(sit, seat)) {
      throw new ModelWhitePromptError(
        `第 ${round} 次坐姿没有写成${seat === 'stool' ? '凳子' : '沙发'}`,
      )
    }
    for (const text of [stand, sit]) {
      const key = normalized(text)
      if (seen.has(key)) {
        throw new ModelWhitePromptError('白底模特姿势写重了，请重新提交')
      }
      seen.add(key)
    }
    const standFallback = args.rounds === 1 ? '站姿' : `站姿 ${round}`
    const sitFallback =
      args.rounds === 1
        ? seat === 'stool'
          ? '坐凳'
          : '坐沙发'
        : seat === 'stool'
          ? `坐凳 ${round}`
          : `坐沙发 ${round}`
    const shared = {
      dossier: args.dossier,
      productCount: args.productCount,
      hasGarment: args.hasGarment,
      hemNote: args.hemNote,
      userPrompt: args.userPrompt,
    }
    stands.push({
      id: `stand-${round}`,
      poseName: poseName(
        textField(record, ['standName', 'standingName']),
        standFallback,
      ),
      prompt: assembleModelWhitePrompt({ ...shared, written: stand }),
    })
    sits.push({
      id: `sit-${round}`,
      poseName: poseName(textField(record, ['sitName', 'sittingName']), sitFallback),
      prompt: assembleModelWhitePrompt({ ...shared, written: sit }),
    })
  })
  return [...stands, ...sits]
}

/**
 * DeepSeek's paragraph leads. The lock restates the face, the shoe, and the white ground.
 * It does not choose a pose.
 */
export function assembleModelWhitePrompt(args: {
  written: string
  dossier: WhiteBgDossier
  productCount: number
  hasGarment: boolean
  hemNote?: string
  userPrompt?: string
}): string {
  const shoes = shoeRange(args.productCount)
  const shoeEnd = 2 + args.productCount
  const hem = args.hemNote?.trim() ? ` Hem note: ${args.hemNote.trim()}.` : ''
  const model = args.hasGarment
    ? 'MODEL: 图1 is the only face reference - her exact face, bone structure, hair colour and hairstyle, skin tone. 图2 locks body shape and proportions only. Do not use any other face. Completely ignore the clothing and the shoes in 图1 and 图2. Her expression is natural and relaxed with a closed-mouth subtle smile, eyes looking straight into the camera lens with true catchlights.'
    : 'MODEL: 图1 is the only face reference - her exact face, bone structure, hair colour and hairstyle, skin tone. 图2 locks body shape, proportions, and the outfit she is already wearing. Do not use any other face. Keep that outfit. Completely ignore the shoes in 图1 and 图2. Her expression is natural and relaxed with a closed-mouth subtle smile, eyes looking straight into the camera lens with true catchlights.'
  const wardrobe = args.hasGarment
    ? `WARDROBE: 图${shoeEnd + 1} is the garment to wear. Reproduce that garment faithfully (cut, colour, fabric, pattern). Ignore the clothing in 图1 and 图2. The hem stays clear of the shoes.${hem}`
    : 'WARDROBE: wear the clothing visible on 图2, the same outfit in every frame. Reproduce its cut, colour, fabric and pattern. Do not replace it with a different wardrobe. If the hem would hide the shoes, raise it only enough that both shoes stay fully visible, without redesigning the garment.'
  const note = args.userPrompt?.trim()
    ? `USER NOTE (apply only where it does not change the face, the shoe, the white background, or the pose already written): ${args.userPrompt.trim()}`
    : ''
  return [
    args.written.trim(),
    model,
    wardrobe,
    `SHOES = THE HERO PRODUCT, highest priority: both feet wear exactly the shoe in ${shoes}. Those images are one pair of ${args.dossier.colorName} shoes (${args.dossier.colorHex}), material ${args.dossier.material}. Identical colour, identical material and surface texture, identical hardware and ornaments (bows, straps, buckles, stitching, logo placement), identical heel shape, height and heel tip colour, correctly built left and right shoe, correct realistic scale on the foot. Only these structures that are actually visible — do not invent seams, hardware, or sole patterns that are not listed: ${args.dossier.structure}. The shoes are rendered with maximum micro-detail and read as large as possible, each shoe about one fifth of the image width, the sharpest element in the frame, fully visible, never hidden by the hem, never cropped by the frame, never blurred.`,
    CAMERA,
    SKIN,
    REALISM,
    BACKGROUND,
    AVOID,
    note,
  ]
    .filter(Boolean)
    .join('\n')
}
