import type { BuyerShowJobInput } from '@vertexidea/shared'

/** Shoe facts DeepSeek reads off the product images. */
export type BuyerShowDossier = {
  /** 0-based index inside the product image list. */
  primaryIndex: number
  colorHex: string
  colorName: string
  material: string
  structure: string
  /** What is actually visible on the product and any auxiliary images. */
  reading: string
}

export type BuyerShowShotPrompt = {
  id: string
  prompt: string
}

export class BuyerShowPromptError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BuyerShowPromptError'
  }
}

type RefRoles = {
  productCount: number
  hasModel: boolean
  hasGarment: boolean
  hasBackground: boolean
}

/**
 * One fixed pose / camera / moment per still.
 * Independent prompt calls cannot see each other, so the difference is assigned here.
 */
const SHOT_BRIEFS = [
  '站着侧身，半身，手机略仰。没有服装图时穿深色大衣；没有场景图时在小区门口。',
  '坐下低头看鞋，鞋靠近镜头。没有服装图时穿针织上衣和长裤；没有场景图时在家里玄关。',
  '走路中途停步，身体略斜。没有服装图时穿风衣；没有场景图时在便利店外。',
  '靠着墙，一只脚微抬，手机从侧面拍。没有服装图时穿衬衫；没有场景图时在地铁通道。',
  '蹲下来看鞋，俯拍，两只鞋都完整。没有服装图时穿卫衣；没有场景图时在公园小路。',
  '镜子前随手自拍，脸可以不完整。没有服装图时穿连衣裙；没有场景图时在卧室镜子前。',
  '坐在矮处，斜侧，自然光。没有服装图时穿开衫；没有场景图时在咖啡馆靠窗的位子。',
  '刚在门口停下，脚更近，两只鞋仍完整。没有服装图时穿西装外套；没有场景图时在电梯厅。',
] as const

export function buyerShowShotBrief(index: number): string {
  const safe = Number.isInteger(index) && index >= 0 ? index : 0
  return SHOT_BRIEFS[safe % SHOT_BRIEFS.length]!
}

function roleLines(roles: RefRoles): string[] {
  const lines: string[] = []
  let cursor = 1
  const productEnd = cursor + roles.productCount - 1
  lines.push(
    roles.productCount === 1
      ? `图${cursor}是商品图，决定这双鞋。`
      : `图${cursor}至图${productEnd}是同一双鞋的商品图。`,
  )
  cursor = productEnd + 1
  if (roles.hasModel) {
    lines.push(`图${cursor}是模特图。`)
    cursor += 1
  }
  if (roles.hasGarment) {
    lines.push(`图${cursor}是服装图。`)
    cursor += 1
  }
  if (roles.hasBackground) {
    lines.push(`图${cursor}是场景图。`)
  }
  return lines
}

export function buyerShowRefUrls(input: BuyerShowJobInput): string[] {
  return [
    ...input.productImageUrls,
    ...(input.modelImageUrl ? [input.modelImageUrl] : []),
    ...(input.garmentImageUrl ? [input.garmentImageUrl] : []),
    ...(input.backgroundImageUrl ? [input.backgroundImageUrl] : []),
  ]
}

export function buyerShowRoles(input: BuyerShowJobInput): RefRoles {
  return {
    productCount: input.productImageUrls.length,
    hasModel: Boolean(input.modelImageUrl),
    hasGarment: Boolean(input.garmentImageUrl),
    hasBackground: Boolean(input.backgroundImageUrl),
  }
}

/**
 * One DeepSeek pass for the whole job: read the references, do not write shots.
 */
export function buildBuyerShowRecognitionPrompt(
  input: BuyerShowJobInput,
): string {
  const note = input.userPrompt?.trim() || '无'
  return [
    '你在识图，不写拍摄提示词。看这些参考图，记下这双鞋和辅助图里实际可见的内容。',
    ...roleLines(buyerShowRoles(input)),
    '只输出一个 JSON 对象，不要 markdown。',
    '字段：primaryIndex（商品图里最能代表颜色的那张，从 0 开始）、colorHex（#RRGGBB）、colorName、material、structure、reading。',
    'reading 是一段中文，按图说明商品图里的鞋，以及模特、服装、场景里实际看见的人、衣服和地点。没有的辅助图不要编。',
    '不要写姿势安排，不要写拍摄提示词，不要返回 shots。',
    '用户说明只帮助判断季节和是否露脸，不能改鞋，不能要求未成年人。',
    `用户说明：${note}`,
  ].join('\n')
}

/**
 * One DeepSeek pass for a single still. The caller repeats this once per count.
 */
export function buildBuyerShowShotPrompt(args: {
  input: BuyerShowJobInput
  dossier: BuyerShowDossier
  shotId: string
}): string {
  const roles = buyerShowRoles(args.input)
  const index = Number(args.shotId) - 1
  const brief = buyerShowShotBrief(index)
  const locks = [
    roles.hasModel
      ? '有模特图：必须是这个人，只按本张差异改姿势、机位和瞬间。'
      : '没有模特图：写一个成年人。',
    roles.hasGarment
      ? '有服装图：必须穿这一件，忽略本张差异里的衣服。'
      : '没有服装图：衣服按本张差异来写。',
    roles.hasBackground
      ? '有场景图：地点必须是这张场景，忽略本张差异里的地点。'
      : '没有场景图：地点按本张差异来写。',
  ]
  const note = args.input.userPrompt?.trim() || '无'
  return [
    '你在为这一张单独写画面提示词。不要写其它张。',
    ...roleLines(roles),
    '下面是识图结果。鞋的颜色、材质和结构以它为准。再看商品图和其他辅助图，理解实际穿着。',
    JSON.stringify({
      primaryIndex: args.dossier.primaryIndex,
      colorHex: args.dossier.colorHex,
      colorName: args.dossier.colorName,
      material: args.dossier.material,
      structure: args.dossier.structure,
      reading: args.dossier.reading,
    }),
    `这是第 ${args.shotId} 张，共 ${args.input.count} 张。`,
    `本张差异：${brief}`,
    '只输出一个 JSON 对象，不要 markdown。字段只有 prompt。',
    'prompt 是一段中文，写这双鞋实际使用中的买家秀。核心是手机随手拍的真实感：可用光，构图可以偏，带一点颗粒，不要影棚白底，不要美容光，不要摆拍。',
    '写明成年人、姿势、机位、瞬间、光线、地点和衣服。两只鞋都完整入画。',
    '不要改鞋的颜色、材质、鞋跟和装饰。人物只能是成年人。不要文字、水印、星级、用户名或评价截图。',
    ...locks,
    '用户说明只影响季节、光线、是否露脸，不能改鞋，不能要求未成年人。',
    `用户说明：${note}`,
  ].join('\n')
}

function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text)
  const raw = fenced?.[1] ?? text
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start < 0 || end <= start) {
    throw new BuyerShowPromptError('种草素材提示词不是 JSON')
  }
  try {
    return JSON.parse(raw.slice(start, end + 1)) as unknown
  } catch {
    throw new BuyerShowPromptError('种草素材提示词 JSON 无法解析')
  }
}

function asRecord(text: string): Record<string, unknown> {
  const parsed = extractJson(text)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new BuyerShowPromptError('种草素材提示词不是对象')
  }
  return parsed as Record<string, unknown>
}

function asText(raw: unknown, label: string): string {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new BuyerShowPromptError(`${label}为空`)
  }
  return raw.trim()
}

export function parseBuyerShowDossier(
  text: string,
  input: BuyerShowJobInput,
): BuyerShowDossier {
  const record = asRecord(text)
  const primaryIndex = record.primaryIndex
  if (
    typeof primaryIndex !== 'number' ||
    !Number.isInteger(primaryIndex) ||
    primaryIndex < 0 ||
    primaryIndex >= input.productImageUrls.length
  ) {
    throw new BuyerShowPromptError('主图序号无效')
  }
  const colorHex = asText(record.colorHex, '颜色值')
  if (!/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(colorHex)) {
    throw new BuyerShowPromptError('颜色值无效')
  }
  return {
    primaryIndex,
    colorHex,
    colorName: asText(record.colorName, '颜色名'),
    material: asText(record.material, '材质'),
    structure: asText(record.structure, '结构'),
    reading: asText(record.reading, '识图内容'),
  }
}

/** One prompt object. A `shots` list is the old batched format and is refused. */
export function parseBuyerShowShotPrompt(
  text: string,
  shotId: string,
): BuyerShowShotPrompt {
  const record = asRecord(text)
  if (Array.isArray(record.shots)) {
    throw new BuyerShowPromptError('种草素材一次只能有一条提示词')
  }
  const prompt = asText(record.prompt, '提示词')
  if (prompt.length < 12) {
    throw new BuyerShowPromptError('提示词过短')
  }
  return { id: shotId, prompt }
}

/**
 * One generated still. The shot text comes from DeepSeek.
 * Phone-snapshot realism is the look; the shoe stays locked to the dossier.
 */
export function buildBuyerShowImagePrompt(args: {
  input: BuyerShowJobInput
  dossier: BuyerShowDossier
  shot: BuyerShowShotPrompt
}): string {
  const roles = buyerShowRoles(args.input)
  const productEnd = roles.productCount
  const shoeRange = roles.productCount === 1 ? '图1' : `图1至图${productEnd}`
  let cursor = productEnd + 1
  const modelLine = roles.hasModel
    ? `人物锁定图${cursor}：同一张脸、同一体型。忽略图${cursor}里原来的鞋。`
    : '人物按这一张的描述，必须是成年人。'
  if (roles.hasModel) cursor += 1
  const garmentLine = roles.hasGarment
    ? `衣服锁定图${cursor}：版型、颜色、面料都跟上。`
    : '衣服按这一张的描述。'
  if (roles.hasGarment) cursor += 1
  const placeLine = roles.hasBackground
    ? `地点锁定图${cursor}：这是那个地方，可以用不同景别和瞬间。`
    : '地点按这一张的描述。'
  const note = args.input.userPrompt?.trim()
    ? `用户说明（不能改鞋，不能改成未成年人）：${args.input.userPrompt.trim()}`
    : ''
  const reading = args.dossier.reading.trim()
    ? `识图里看见的内容：${args.dossier.reading.trim()}`
    : ''
  const anchor =
    args.dossier.primaryIndex === 0
      ? shoeRange
      : `图${args.dossier.primaryIndex + 1}`
  return [
    '新生成一张这双鞋实际使用中的买家秀。核心观感是手机随手拍的真实感：可用光，构图可以不居中，带一点手机颗粒，不要影棚白底，不要美容光，不要摆拍。这是按参考图重新拍摄的画面，不是在一张成片上替换。',
    `这一张：${args.shot.prompt}`,
    `鞋子锁定：两只脚都穿 ${shoeRange} 里的同一双鞋。颜色是${args.dossier.colorName}（${args.dossier.colorHex}），以${anchor}为准。材质：${args.dossier.material}。只保留这些实际可见的结构，不要发明参考图里没有的缝线、五金或鞋底：${args.dossier.structure}。左右脚正确，两只鞋都完整入画，鞋楦不要被广角拉变形。`,
    modelLine,
    garmentLine,
    placeLine,
    reading,
    '相机：手机随手拍。适中焦距，可用光，构图可以略不居中，保留一点颗粒。不要影棚白底，不要美容光。',
    '禁止：文字、水印、星级、用户名、平台界面、未成年人、畸形的手或脚、被裁掉的鞋。',
    note,
  ]
    .filter(Boolean)
    .join('\n')
}
