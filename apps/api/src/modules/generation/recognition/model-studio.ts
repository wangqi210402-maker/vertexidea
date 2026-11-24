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
  assignModelStudioVariations,
  buildModelStudioPromptWriterMessages,
  parseModelStudioPlainPrompt,
  type ModelStudioBuiltPrompt,
} from '../prompts/model-studio.js'
import { assignModelStudioNames } from '../prompts/model-studio-names.js'
export type ModelStudioPromptWriterDeps = {
  /** Injected for tests — returns raw DeepSeek assistant text. */
  complete?: (messages: { role: string; content: string }[]) => Promise<string>
  cfg?: DeepseekHttpConfig
  random?: () => number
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
 * One independent DeepSeek call per still. The calls do not share a conversation.
 * Create path must never call this.
 */
export async function writeModelStudioStillPrompts(
  input: ModelStudioJobInput,
  deps: ModelStudioPromptWriterDeps = {},
): Promise<ModelStudioBuiltPrompt[]> {
  const random = deps.random ?? Math.random
  const variations = assignModelStudioVariations(input.count, random)
  const complete =
    deps.complete ??
    (async (msgs: { role: string; content: string }[]) => {
      if (!deps.cfg) throw new Error('DeepSeek 通道运行时未配置')
      const payload = await chatCompletions(deps.cfg, {
        model: DEEPSEEK_RECOGNITION_MODEL,
        messages: msgs,
        max_tokens: Math.min(8192, DEEPSEEK_FLASH_MAX_OUTPUT_TOKENS),
        temperature: 0.9,
      })
      const content = contentFromResponse(payload)
      if (!content) throw new Error('DeepSeek 虚拟模特提示词为空')
      return content
    })

  const written = await Promise.all(
    variations.map(async (variation, index) => {
      const raw = await complete(
        buildModelStudioPromptWriterMessages(input, variation),
      )
      return {
        prompt: parseModelStudioPlainPrompt(raw),
        poseName: `第${index + 1}张`,
      }
    }),
  )
  const names = assignModelStudioNames(written.length, random)
  const stills = written.map((row, index) => ({
    prompt: row.prompt,
    poseName: row.poseName,
    label: names[index] ?? `模特 ${index + 1}`,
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
