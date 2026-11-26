import type { EffectgenSwapMode } from '@vertexidea/shared'
import type { DeepseekHttpConfig } from '../../channels/deepseek/http.js'
import {
  recognizeDeepSeekImages,
  type DeepSeekRecognitionInput,
} from '../../channels/deepseek/recognize.js'
import {
  effectSlotCounts,
  effectSlotsActive,
} from '../prompts/effect-slots.js'
import { buildJointEffectRecognitionPrompt } from '../prompts/joint-effect.js'
import {
  EFFECT_EDIT_PROMPT_MAX_CHARS,
  effectReplacementPromptFor,
} from '../prompts/effect-replacement.js'

export type EffectView = 'rear' | 'other' | 'uncertain'

/** Shown when recognition refuses without a known reason code. */
export const JOINT_EFFECT_REFUSAL_FALLBACK =
  '这些图片无法完成换鞋，请检查效果图和商品图'

const JOINT_EFFECT_REFUSAL_REASONS: Record<string, string> = {
  no_shoe: '效果图里看不到可替换的鞋',
  color_conflict: '商品图颜色不一致，请只保留同一双鞋的照片',
  style_conflict: '商品图不是同一款鞋',
  no_product_shoe: '商品图里没有鞋',
  color_unclear: '看不清商品图的主要颜色',
  pose_unclear: '看不清效果图里鞋的位置和穿着方式',
  unmatched: '商品图对不上效果图里的鞋',
  unclear_slot: '有商品图无法判断是鞋、衣服还是背景',
}

/**
 * User-facing Chinese when the model opens with CANNOT_EDIT.
 * Null when the text is not a refusal header; a later mention still fails closed.
 */
export function jointEffectRefusalMessage(text: string): string | null {
  const lines = text
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const first = lines[0] ?? ''
  if (!/^CANNOT_EDIT\b/i.test(first)) return null
  const inline = first.replace(/^CANNOT_EDIT\b[:\s]*/i, '').trim()
  const code = (inline || lines[1] || '').split(/\s+/)[0]?.toLowerCase() ?? ''
  return JOINT_EFFECT_REFUSAL_REASONS[code] ?? JOINT_EFFECT_REFUSAL_FALLBACK
}

export type JointEffectRecognitionResult = {
  prompt: string
  view?: EffectView
  editPrompt: string
}

export type JointEffectRecognitionDeps = {
  /** Read rear-view in the same joint vision call — never a second classifier. */
  detectRearView?: boolean
  swapMode?: EffectgenSwapMode
  recognize?: (input: DeepSeekRecognitionInput) => Promise<string>
  cfg?: DeepseekHttpConfig
}

/**
 * DeepSeek joint recognition → inject EDIT_PROMPT into mode-aware replacement template.
 * Create path must never call this.
 */
export async function prepareJointEffectPrompt(
  input: {
    effectImageUrls: string[]
    productImageUrls: string[]
    modelImageUrls?: string[]
    garmentImageUrls?: string[]
    backgroundImageUrls?: string[]
    swapMode?: EffectgenSwapMode
    userPrompt?: string
  },
  deps: JointEffectRecognitionDeps = {},
): Promise<JointEffectRecognitionResult> {
  const effects = input.effectImageUrls.filter(Boolean)
  const products = input.productImageUrls.filter(Boolean)
  const models = (input.modelImageUrls ?? []).filter(Boolean)
  const garments = (input.garmentImageUrls ?? []).filter(Boolean)
  const backgrounds = (input.backgroundImageUrls ?? []).filter(Boolean)
  if (effects.length !== 1) throw new Error('联合识别必须恰好有一张效果图')
  const slots = effectSlotCounts({
    productCount: products.length,
    modelCount: models.length,
    garmentCount: garments.length,
    backgroundCount: backgrounds.length,
  })
  if (!products.length && !effectSlotsActive(slots)) {
    throw new Error('联合识别缺少商品图')
  }
  if (
    products.length + models.length + garments.length + backgrounds.length <
    1
  ) {
    throw new Error('联合识别缺少参考图')
  }

  const swapMode = deps.swapMode ?? input.swapMode ?? 'shoes'
  const urls = [effects[0]!, ...products, ...models, ...garments, ...backgrounds]
  const recognize =
    deps.recognize ??
    (async (req: DeepSeekRecognitionInput) => {
      if (!deps.cfg) throw new Error('DeepSeek 通道运行时未配置')
      return recognizeDeepSeekImages(deps.cfg, req)
    })

  const text = await recognize({
    prompt: buildJointEffectRecognitionPrompt(products.length, {
      detectRearView: deps.detectRearView,
      swapMode,
      userPrompt: input.userPrompt,
      modelCount: models.length,
      garmentCount: garments.length,
      backgroundCount: backgrounds.length,
    }),
    imageUrls: urls,
  })

  let body = text.trim()
  const refusal = jointEffectRefusalMessage(body)
  if (refusal) throw new Error(refusal)

  let view: EffectView | undefined
  if (deps.detectRearView) {
    const header = body.match(/^VIEW=(rear|other|uncertain)\r?\n/)
    if (!header) throw new Error('联合识别缺少有效的后跟视角标记')
    view = header[1] as EffectView
    body = body.slice(header[0].length).trim()
    if (/\bVIEW\s*=/.test(body)) {
      throw new Error('联合识别返回了重复的视角标记')
    }
  }

  const editPrompt = body.replace(/\s+/g, ' ')
  if (!editPrompt || /\bCANNOT_EDIT\b/i.test(editPrompt)) {
    throw new Error(JOINT_EFFECT_REFUSAL_FALLBACK)
  }
  if (
    editPrompt.length > EFFECT_EDIT_PROMPT_MAX_CHARS ||
    /^["{\[]/.test(editPrompt) ||
    editPrompt.includes(String.fromCharCode(96).repeat(3)) ||
    /\{\{|\b(?:shoe_\d+|product_ref_\d+|SCENE_JSON|PRODUCT_JSON)\b|"(?:scene|target|edit_prompt)"\s*:/.test(
      editPrompt,
    )
  ) {
    throw new Error(
      `联合识别换鞋指令无效：需不超过${EFFECT_EDIT_PROMPT_MAX_CHARS}字的纯文本，不含JSON或内部字段`,
    )
  }

  const imageNumbers = [...editPrompt.matchAll(/图\s*(\d+)/g)].map((m) =>
    Number(m[1]),
  )
  if (imageNumbers.some((index) => index < 1 || index > urls.length)) {
    throw new Error('联合识别换鞋指令引用了不存在的图片编号')
  }

  // Color is guidance for the editor, not a gate: expand short #RGB → #RRGGBB
  // when present; never reject for missing / extra / oddly-formed hex.
  const normalizedEdit = normalizeEditPromptHex(editPrompt)

  const fixedPrompt = effectReplacementPromptFor(swapMode, view, slots)
  const prompt = fixedPrompt.replace('{{EDIT_PROMPT}}', () => normalizedEdit)
  return view
    ? { prompt, view, editPrompt: normalizedEdit }
    : { prompt, editPrompt: normalizedEdit }
}

/** Expand #RGB / #RGBA → six/eight-digit forms; leave other tokens untouched. */
export function normalizeEditPromptHex(text: string): string {
  return text.replace(/#([0-9a-f]{3,8})\b/gi, (raw, hex: string) => {
    const h = hex.toLowerCase()
    if (h.length === 3) {
      return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`
    }
    if (h.length === 4) {
      return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}`
    }
    return `#${h}`
  })
}

/** Dev / smoke: skip live recognition with a fixed EDIT_PROMPT injection. */
export function buildSkipRecognitionPrompt(
  productCount: number,
  swapMode: EffectgenSwapMode = 'shoes',
  slotsInput?: {
    modelCount?: number
    garmentCount?: number
    backgroundCount?: number
  },
): JointEffectRecognitionResult {
  const slots = effectSlotCounts({
    productCount,
    modelCount: slotsInput?.modelCount,
    garmentCount: slotsInput?.garmentCount,
    backgroundCount: slotsInput?.backgroundCount,
  })
  if (productCount < 1 && !effectSlotsActive(slots)) {
    throw new Error('联合识别缺少商品图')
  }
  const editPrompt = effectSlotsActive(slots)
    ? '按已上传槽位替换图1中的对应内容；主色 #808080，辅色 #404040。'
    : productCount === 1
      ? '图1中可见鞋改为图2同款；主色 #808080，辅色 #404040。'
      : `图1中可见鞋改为图2至图${productCount + 1}同款；主色 #808080，辅色 #404040。`
  const prompt = effectReplacementPromptFor(swapMode, undefined, slots).replace(
    '{{EDIT_PROMPT}}',
    () => editPrompt,
  )
  return { prompt, view: 'other', editPrompt }
}
