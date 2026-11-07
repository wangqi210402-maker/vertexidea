import type { AdminModelDebugResult } from '@vertexidea/shared'
import type { ChannelRuntime } from '../types.js'
import {
  type DebugCallInput,
  debugChatMaxTokens,
  makeDebugResult,
} from '../debug-shared.js'
import { chatCompletions, type DeepseekHttpConfig } from './http.js'

export async function deepseekDebugCall(
  runtime: ChannelRuntime,
  input: DebugCallInput,
): Promise<AdminModelDebugResult> {
  const startedAt = Date.now()
  const channelId = 'deepseek' as const
  if (!runtime.apiKey) {
    return makeDebugResult({
      ok: false,
      startedAt,
      channelId,
      modelKey: input.modelKey,
      modality: input.modality,
      summary: 'API key not configured',
    })
  }
  if (input.modality !== 'text') {
    return makeDebugResult({
      ok: false,
      startedAt,
      channelId,
      modelKey: input.modelKey,
      modality: input.modality,
      summary: `DeepSeek 调试仅支持 text，当前为 ${input.modality}`,
    })
  }

  const cfg: DeepseekHttpConfig = {
    baseUrl: runtime.baseUrl,
    apiKey: runtime.apiKey,
    proxyUrl: runtime.proxyUrl,
  }

  try {
    const payload = await chatCompletions(cfg, {
      model: input.modelKey,
      messages: input.messages,
      max_tokens: debugChatMaxTokens(input.messages),
      temperature: 0,
    })
    return makeDebugResult({
      ok: true,
      startedAt,
      channelId,
      modelKey: input.modelKey,
      modality: input.modality,
      summary: 'chat completions 成功',
      payload,
      upstreamStatus: 200,
    })
  } catch (err) {
    return makeDebugResult({
      ok: false,
      startedAt,
      channelId,
      modelKey: input.modelKey,
      modality: input.modality,
      summary: err instanceof Error ? err.message : 'debug call failed',
    })
  }
}
