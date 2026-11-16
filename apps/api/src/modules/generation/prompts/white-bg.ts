import {
  WHITE_BG_ANGLE_LABEL,
  type WhiteBgAngleId,
} from '@vertexidea/shared'

/** One shoe, described only from the uploaded product images. */
export type WhiteBgDossier = {
  /** 0-based index of the color / texture anchor inside the uploaded list. */
  primaryIndex: number
  colorHex: string
  colorName: string
  material: string
  structure: string
}

const CAMERA: Record<WhiteBgAngleId, string> = {
  side45:
    '机位：鞋头朝画面左前方，镜头在前方偏左 45°、略俯视，可见鞋头正面、外侧面和部分鞋口。不要改成正侧面或正俯视。',
  front:
    '机位：鞋头笔直正对镜头，镜头与鞋同高平视，画面左右对称。不要改成侧面或俯视。',
  inner:
    '机位：足弓那一侧的正侧面平视，完整侧面轮廓。内侧没有参考图里不存在的装饰件。',
  heel:
    '机位：后跟笔直正对镜头，镜头与鞋同高平视，画面左右对称。不要改成侧面。',
  sole:
    '机位：鞋底朝上正对镜头，鞋头朝上、后跟朝下，正上方 90 度垂直俯拍。只画参考图里实际拍到的大底和跟底，没拍到的纹路、钢印、天皮不要补。',
  top:
    '机位：鞋口朝上，鞋头朝上、后跟朝下，正上方 90 度垂直俯拍。不要改成斜侧面。',
}

/**
 * Ask DeepSeek to write a structure dossier for one shoe model.
 * Output is a fixed header, not JSON.
 */
export function buildWhiteBgRecognitionPrompt(
  imageCount: number,
  userPrompt?: string,
): string {
  const last = imageCount === 1 ? '图1' : `图1至图${imageCount}`
  const note = userPrompt?.trim()
    ? `\n\n【用户补充需求】\n${userPrompt.trim()}\n若补充说明指定了颜色或质感基准图，以该说明为准，STATUS 必须是 ok，并在 COLOR / PRIMARY 里落实。与「只能是同一型号、不能脑补没拍到的结构」冲突时，以硬约束为准。`
    : ''
  return `你在为电商白底图整理同一双鞋的结构档案。${last}都是这一只鞋的商品图（不同角度或细节），不是多款鞋，也不是场景图。这是一次性任务，不能再问用户选色。

硬约束：
- 全部图片必须是同一个型号。鞋头、跟型、品类、装饰扣对不上，就是多个型号。
- 只写画面里实际看得到的结构。没拍到的鞋底、跟底、内里、五金、车线、拼缝，一个都不要猜，也不要写「通常会有」。
- 目标色默认以图1为准。没有【用户补充需求】时 PRIMARY=1，COLOR / COLOR_NAME / MATERIAL 取自图1；不要因为其它角度深浅、反光、阴影不同就拒绝出档。
- 拼色鞋取鞋面主色（一块主色），不要当成多款色。
- 仅当【用户补充需求】明确指定颜色或基准图时，才改 PRIMARY / COLOR；否则禁止自行换色、也禁止以「多色」为由拒绝。

只按下面的纯文本返回，不要 JSON，不要 Markdown，不要解释：
STATUS=ok 或 multi_model 或 cannot
PRIMARY=图片序号
COLOR=#RRGGBB
COLOR_NAME=颜色和材质的短称呼
MATERIAL=贯穿全部角度的质感关键词
STRUCTURE=这一款实际可见的鞋型、跟型、面材、装饰、内里、大底。一句到三句。

STATUS 含义：
- ok：能确认是同一型号，并已给出目标色（默认图1）。
- multi_model：明显不是同一双鞋。
- cannot：图太糊、没有鞋、或无法可靠描述结构。
不要返回 multi_color。若仍看到色差，按图1出 ok。
multi_model、cannot 时，仍输出上述字段，STRUCTURE 写看不清的原因。${note}`
}

const STATUS_SET = new Set(['ok', 'multi_model', 'multi_color', 'cannot'])

function field(text: string, name: string): string | undefined {
  const match = text.match(new RegExp(`^${name}=(.*)$`, 'm'))
  return match?.[1]?.trim()
}

/**
 * Parse the recognition dossier. Throws a user-facing message when the
 * set must not be generated.
 */
export function parseWhiteBgRecognition(
  raw: string,
  imageCount: number,
): WhiteBgDossier {
  const text = raw
    .trim()
    .replace(/^```[a-z]*\s*/i, '')
    .replace(/\s*```$/, '')
    .trim()
  const status = field(text, 'STATUS')?.toLowerCase()
  if (!status || !STATUS_SET.has(status)) {
    throw new Error('识图结果缺少有效的状态，请换一组更清晰的同款商品图')
  }
  if (status === 'multi_model') {
    throw new Error('商品图里有多个型号，请只保留同一双鞋的图片后再提交')
  }
  if (status === 'cannot') {
    throw new Error('无法从商品图确认同一双鞋的结构，请换更清晰的同款图片')
  }
  // Legacy models may still emit multi_color. Product path is single-shot:
  // default to 图1 / provided COLOR instead of asking the user to clarify.

  const colorHex = field(text, 'COLOR') ?? ''
  if (!/^#[0-9a-f]{6}$/i.test(colorHex)) {
    throw new Error('识图没有给出有效的目标色，请换更清晰的同款图片后重试')
  }
  const structureAt = text.search(/^STRUCTURE=/m)
  const structure =
    structureAt < 0
      ? ''
      : text.slice(structureAt + 'STRUCTURE='.length).trim()
  if (structure.length < 4 || structure.length > 800) {
    throw new Error('识图没有给出可用的结构描述，请换更清晰的同款图片')
  }
  if (/^[\s]*[{[]/.test(structure) || structure.includes('```')) {
    throw new Error('识图结果格式无效，请重试')
  }

  const primaryRaw = Number(field(text, 'PRIMARY'))
  const primaryIndex =
    Number.isInteger(primaryRaw) &&
    primaryRaw >= 1 &&
    primaryRaw <= imageCount
      ? primaryRaw - 1
      : 0

  const colorName = field(text, 'COLOR_NAME')?.replace(/\s+/g, '') || colorHex
  const material =
    field(text, 'MATERIAL')?.replace(/\s+/g, ' ') || '与参考图一致的材质'

  return {
    primaryIndex,
    colorHex: colorHex.toUpperCase(),
    colorName,
    material,
    structure: structure.replace(/\s+/g, ' '),
  }
}

/** Put the color / texture anchor first. Other refs keep their relative order. */
export function orderWhiteBgRefs(
  urls: string[],
  primaryIndex: number,
): string[] {
  if (primaryIndex <= 0 || primaryIndex >= urls.length) return [...urls]
  const primary = urls[primaryIndex]
  if (!primary) return [...urls]
  return [primary, ...urls.filter((_, index) => index !== primaryIndex)]
}

/** Fixed camera skeleton plus the dossier. One prompt per selected angle. */
export function buildWhiteBgAnglePrompt(
  angle: WhiteBgAngleId,
  dossier: WhiteBgDossier,
  userPrompt?: string,
): string {
  const note = userPrompt?.trim()
    ? `\n用户补充（只落实不改变型号和机位的部分）：${userPrompt.trim()}`
    : ''
  return `电商产品白底图：一只${dossier.colorName}女鞋的${WHITE_BG_ANGLE_LABEL[angle]}。这是参考图里的同一型号，不要换成别的鞋型。
颜色务必是${dossier.colorName}（${dossier.colorHex}），不要其它颜色。
质感：${dossier.material}。全部角度保持同一种质感。
${CAMERA[angle]}
只画下面这些实际看得到的结构，列表里没有的拼缝、车线、五金、搭带、鞋底纹、跟底和钢印都不要添加：${dossier.structure}
背景必须纯白 RGB(255,255,255)，四角纯白无暗角，鞋下不要任何投影，不要灰雾，不要地面，边缘干净利落。
画面中只有这一只鞋，无文字、无水印、无 logo。不要把参考图的背景、道具或第二只鞋画进来。${note}`
}
