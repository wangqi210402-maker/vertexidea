import type { BuyerShowJobInput } from '@vertexidea/shared'

/** Shoe facts DeepSeek reads off the product images. */
export type BuyerShowDossier = {
  /** 0-based index inside the product image list. */
  primaryIndex: number
  colorHex: string
  colorName: string
  material: string
  structure: string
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
    lines.push(`图${cursor}是模特图，人物必须是这个人。`)
    cursor += 1
  }
  if (roles.hasGarment) {
    lines.push(`图${cursor}是服装图，衣服必须是这一件。`)
    cursor += 1
  }
  if (roles.hasBackground) {
    lines.push(`图${cursor}是场景图，地点必须是这个地方。`)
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
 * One DeepSeek pass: read every reference and the user's note,
 * then write exactly `count` different buyer-show prompts.
 */
export function buildBuyerShowRecognitionPrompt(
  input: BuyerShowJobInput,
): string {
  const roles = buyerShowRoles(input)
  const note = input.userPrompt?.trim() || '无'
  const locks = [
    roles.hasModel
      ? '有模特图：每一条都是这个人，只改姿势、机位和瞬间。'
      : '没有模特图：每一条是不同的成年人。',
    roles.hasGarment
      ? '有服装图：每一条都穿这一件。'
      : '没有服装图：每一条的衣服不同。',
    roles.hasBackground
      ? '有场景图：每一条的地点都是这张场景，用景别和瞬间区分。'
      : '没有场景图：每一条的地点不同。',
  ]
  return [
    `你是电商鞋类买家秀的提示词编剧。看这些参考图和用户说明，为同一次提交写 ${input.count} 条互不相同的买家秀画面提示词。`,
    ...roleLines(roles),
    '只输出一个 JSON 对象，不要 markdown。',
    '字段：primaryIndex（商品图里最能代表颜色的那张，从 0 开始）、colorHex（#RRGGBB）、colorName、material、structure、shots。',
    `shots 长度必须是 ${input.count}。每项是 {"id":"1","prompt":"..."}，id 从 1 连续编号。`,
    '每条 prompt 是一段中文画面描述，写明成年人、姿势、机位、瞬间、光线、地点和衣服。',
    '每条至少在姿势、机位、瞬间里和其它条错开两项。prompt 正文不能相同。',
    '鞋必须是商品图里的那一双，不要改颜色、材质、鞋跟和装饰。两只鞋都完整入画。',
    ...locks,
    '人物只能是成年人。不要文字、水印、星级、用户名或评价截图。',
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
    throw new BuyerShowPromptError('买家秀提示词不是 JSON')
  }
  try {
    return JSON.parse(raw.slice(start, end + 1)) as unknown
  } catch {
    throw new BuyerShowPromptError('买家秀提示词 JSON 无法解析')
  }
}

function asText(raw: unknown, label: string): string {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new BuyerShowPromptError(`${label}为空`)
  }
  return raw.trim()
}

function promptKey(prompt: string): string {
  return prompt.replace(/\s+/g, ' ').trim()
}

export function parseBuyerShowRecognition(
  text: string,
  input: BuyerShowJobInput,
): { dossier: BuyerShowDossier; shots: BuyerShowShotPrompt[] } {
  const parsed = extractJson(text)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new BuyerShowPromptError('买家秀提示词不是对象')
  }
  const record = parsed as Record<string, unknown>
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
  const shotsRaw = record.shots
  if (!Array.isArray(shotsRaw) || shotsRaw.length !== input.count) {
    throw new BuyerShowPromptError('提示词条数与张数不一致')
  }
  const shots: BuyerShowShotPrompt[] = shotsRaw.map((item, index) => {
    const prompt =
      typeof item === 'string'
        ? item
        : item && typeof item === 'object'
          ? (item as { prompt?: unknown }).prompt
          : ''
    const textPrompt = asText(prompt, `第${index + 1}条提示词`)
    if (textPrompt.length < 12) {
      throw new BuyerShowPromptError(`第${index + 1}条提示词过短`)
    }
    return { id: String(index + 1), prompt: textPrompt }
  })
  const seen = new Set<string>()
  for (const shot of shots) {
    const key = promptKey(shot.prompt)
    if (seen.has(key)) throw new BuyerShowPromptError('提示词正文重复')
    seen.add(key)
  }
  return {
    dossier: {
      primaryIndex,
      colorHex,
      colorName: asText(record.colorName, '颜色名'),
      material: asText(record.material, '材质'),
      structure: asText(record.structure, '结构'),
    },
    shots,
  }
}

/**
 * One generated still. The shot text comes from DeepSeek.
 * The rest locks the shoe and any uploaded person, garment, or place.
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
  const anchor =
    args.dossier.primaryIndex === 0
      ? shoeRange
      : `图${args.dossier.primaryIndex + 1}`
  return [
    '新生成一张买家秀照片。这是按参考图重新拍摄的画面，不是在一张成片上替换。',
    `这一张：${args.shot.prompt}`,
    `鞋子最高优先级：两只脚都穿 ${shoeRange} 里的同一双鞋。颜色是${args.dossier.colorName}（${args.dossier.colorHex}），以${anchor}为准。材质：${args.dossier.material}。只保留这些实际可见的结构，不要发明参考图里没有的缝线、五金或鞋底：${args.dossier.structure}。左右脚正确，两只鞋都完整入画，鞋楦不要被广角拉变形。`,
    modelLine,
    garmentLine,
    placeLine,
    '相机：适中焦距，可用光，构图可以略不居中，带一点手机随手拍的颗粒。不要影棚白底，不要美容光。',
    '禁止：文字、水印、星级、用户名、平台界面、未成年人、畸形的手或脚、被裁掉的鞋。',
    note,
  ]
    .filter(Boolean)
    .join('\n')
}
