import type { EffectgenSwapMode } from '@vertexidea/shared'
import type { DeepseekHttpConfig } from '../../channels/deepseek/http.js'
import {
  recognizeDeepSeekImages,
  type DeepSeekRecognitionInput,
} from '../../channels/deepseek/recognize.js'
import { buildJointEffectRecognitionPrompt } from '../prompts/joint-effect.js'
import {
  EFFECT_EDIT_PROMPT_MAX_CHARS,
  effectReplacementPromptFor,
} from '../prompts/effect-replacement.js'

export type EffectView = 'rear' | 'other' | 'uncertain'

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
    swapMode?: EffectgenSwapMode
    userPrompt?: string
  },
  deps: JointEffectRecognitionDeps = {},
): Promise<JointEffectRecognitionResult> {
  const effects = input.effectImageUrls.filter(Boolean)
  const products = input.productImageUrls.filter(Boolean)
  if (effects.length !== 1) throw new Error('联合识别必须恰好有一张效果图')
  if (!products.length) throw new Error('联合识别缺少商品图')

  const swapMode = deps.swapMode ?? input.swapMode ?? 'shoes'
  const urls = [effects[0]!, ...products]
  const recognize =
    deps.recognize ??
    (async (req: DeepSeekRecognitionInput) => {
      if (!deps.cfg) throw new Error('DeepSeek channel runtime missing')
      return recognizeDeepSeekImages(deps.cfg, req)
    })

  const text = await recognize({
    prompt: buildJointEffectRecognitionPrompt(products.length, {
      detectRearView: deps.detectRearView,
      swapMode,
      userPrompt: input.userPrompt,
    }),
    imageUrls: urls,
  })

  let body = text.trim()
  let view: EffectView | undefined
  if (deps.detectRearView && body !== 'CANNOT_EDIT') {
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
    throw new Error('联合识别未能提供可靠的换鞋指令')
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
  if (imageNumbers.some((index) => index < 1 || index > products.length + 1)) {
    throw new Error('联合识别换鞋指令引用了不存在的图片编号')
  }

  const colorCodes = editPrompt.match(/#[a-z0-9]+/gi) ?? []
  if (
    !colorCodes.length ||
    colorCodes.some((code) => !/^#[0-9a-f]{6}$/i.test(code)) ||
    new Set(colorCodes.map((c) => c.toUpperCase())).size > 3
  ) {
    throw new Error('联合识别换鞋指令需包含1～3个有效的六位HEX色码')
  }

  const fixedPrompt = effectReplacementPromptFor(swapMode, view)
  const prompt = fixedPrompt.replace('{{EDIT_PROMPT}}', () => editPrompt)
  return view ? { prompt, view, editPrompt } : { prompt, editPrompt }
}

/** Dev / smoke: skip live recognition with a fixed EDIT_PROMPT injection. */
export function buildSkipRecognitionPrompt(
  productCount: number,
  swapMode: EffectgenSwapMode = 'shoes',
): JointEffectRecognitionResult {
  if (productCount < 1) throw new Error('联合识别缺少商品图')
  const editPrompt =
    productCount === 1
      ? '图1中可见鞋改为图2同款；主色 #808080，辅色 #404040。'
      : `图1中可见鞋改为图2至图${productCount + 1}同款；主色 #808080，辅色 #404040。`
  const prompt = effectReplacementPromptFor(swapMode).replace(
    '{{EDIT_PROMPT}}',
    () => editPrompt,
  )
  return { prompt, view: 'other', editPrompt }
}
