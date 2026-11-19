import { extractAssistantText } from '../channels/debug-shared.js'
import type { OutboundClient } from '../channels/egress/outbound.js'
import { chatCompletions } from '../channels/deepseek/http.js'
import { DEEPSEEK_RECOGNITION_MODEL } from '../channels/deepseek/recognize.js'

const TRANSLATE_TIMEOUT_MS = 12_000

const SYSTEM_PROMPT =
  '把用户给出的失败原因译成一句简体中文，给做图的用户看。只输出译文。不要建议，不要解释，不要保留英文原句。已经是中文就原样返回。'

type TranslateChannels = {
  isRoutable(opts: { channelId: string; modelKey: string }): Promise<boolean>
  resolveRuntime(channelId: string): Promise<{
    enabled: boolean
    baseUrl: string
    apiKey: string | null
    outbound: OutboundClient
  } | null>
}

/**
 * One DeepSeek chat call. Throws when the channel is not routable or the
 * reply is empty, so the localizer can keep the original text.
 */
export function createDeepseekErrorTranslator(
  channels: TranslateChannels,
): (source: string) => Promise<string> {
  return async (source) => {
    const routable = await channels.isRoutable({
      channelId: 'deepseek',
      modelKey: DEEPSEEK_RECOGNITION_MODEL,
    })
    if (!routable) throw new Error('deepseek not routable')
    const runtime = await channels.resolveRuntime('deepseek')
    if (!runtime?.enabled || !runtime.apiKey) {
      throw new Error('deepseek not routable')
    }
    const payload = await withTimeout(
      chatCompletions(
        {
          baseUrl: runtime.baseUrl,
          apiKey: runtime.apiKey,
          outbound: runtime.outbound,
        },
        {
          model: DEEPSEEK_RECOGNITION_MODEL,
          temperature: 0,
          max_tokens: 200,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: source },
          ],
        },
      ),
      TRANSLATE_TIMEOUT_MS,
    )
    const text = extractAssistantText(payload)
    if (!text) throw new Error('empty translation')
    return text
  }
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('translate timeout')), ms)
    work.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (err) => {
        clearTimeout(timer)
        reject(err)
      },
    )
  })
}
