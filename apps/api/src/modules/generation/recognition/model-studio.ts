import type { ModelStudioJobInput } from '@vertexidea/shared'
import {
  chatCompletions,
  type DeepseekHttpConfig,
} from '../../channels/deepseek/http.js'
import {
  DEEPSEEK_FLASH_MAX_OUTPUT_TOKENS,
  DEEPSEEK_RECOGNITION_MODEL,
} from '../../channels/deepseek/recognize.js'
import {
  appendModelStudioCommon,
  buildModelStudioPromptWriterMessages,
  parseModelStudioWriterResponse,
  type ModelStudioBuiltPrompt,
} from '../prompts/model-studio.js'

export type ModelStudioPromptWriterDeps = {
  /** Injected for tests — returns raw DeepSeek assistant text. */
  complete?: (messages: { role: string; content: string }[]) => Promise<string>
  cfg?: DeepseekHttpConfig
}

function contentFromResponse(data: unknown): string {
  if (!data || typeof data !== 'object') return ''
  const choices = (data as { choices?: unknown }).choices
  if (!Array.isArray(choices) || choices.length === 0) return ''
  const message = (choices[0] as { message?: { content?: unknown } })?.message
  const content = message?.content
  return typeof content === 'string' ? content.trim() : ''
}

/**
 * One DeepSeek chat pass → N English T2I cores with COMMON appended.
 * Create path must never call this.
 */
export async function writeModelStudioStillPrompts(
  input: ModelStudioJobInput,
  deps: ModelStudioPromptWriterDeps = {},
): Promise<ModelStudioBuiltPrompt[]> {
  const messages = buildModelStudioPromptWriterMessages(input)
  const complete =
    deps.complete ??
    (async (msgs: { role: string; content: string }[]) => {
      if (!deps.cfg) throw new Error('DeepSeek 通道运行时未配置')
      const payload = await chatCompletions(deps.cfg, {
        model: DEEPSEEK_RECOGNITION_MODEL,
        messages: msgs,
        max_tokens: Math.min(8192, DEEPSEEK_FLASH_MAX_OUTPUT_TOKENS),
        temperature: input.count > 1 ? 0.9 : 0.4,
      })
      const content = contentFromResponse(payload)
      if (!content) throw new Error('DeepSeek 虚拟模特提示词为空')
      return content
    })

  const raw = await complete(messages)
  const cores = parseModelStudioWriterResponse(raw, input.count)
  const stills = cores.map((s) => ({
    ...s,
    prompt: appendModelStudioCommon(s.prompt, input.body, input.region),
  }))

  console.info(
    JSON.stringify({
      event: 'model_studio_prompts_ready',
      count: stills.length,
      hasUserPrompt: Boolean(input.userPrompt?.trim()),
    }),
  )
  return stills
}
