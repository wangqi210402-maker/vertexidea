import type { DeepseekHttpConfig } from '../../channels/deepseek/http.js'
import {
  recognizeDeepSeekImages,
  type DeepSeekRecognitionInput,
} from '../../channels/deepseek/recognize.js'
import {
  buildWhiteBgRecognitionPrompt,
  parseWhiteBgRecognition,
  type WhiteBgDossier,
} from '../prompts/white-bg.js'

export type WhiteBgRecognitionDeps = {
  recognize?: (input: DeepSeekRecognitionInput) => Promise<string>
  cfg?: DeepseekHttpConfig
}

/**
 * One DeepSeek pass over the same-model product images.
 * Create path must never call this.
 */
export async function prepareWhiteBgDossier(
  input: { imageUrls: string[]; userPrompt?: string },
  deps: WhiteBgRecognitionDeps = {},
): Promise<WhiteBgDossier> {
  const urls = input.imageUrls.filter(Boolean)
  if (!urls.length) throw new Error('请至少上传一张同一型号的商品图')
  const recognize =
    deps.recognize ??
    (async (req: DeepSeekRecognitionInput) => {
      if (!deps.cfg) throw new Error('DeepSeek channel runtime missing')
      return recognizeDeepSeekImages(deps.cfg, req)
    })
  const text = await recognize({
    prompt: buildWhiteBgRecognitionPrompt(urls.length, input.userPrompt),
    imageUrls: urls,
  })
  return parseWhiteBgRecognition(text, urls.length)
}
