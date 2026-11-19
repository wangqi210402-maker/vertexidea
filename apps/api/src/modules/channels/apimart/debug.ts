import type { AdminModelDebugResult } from '@vertexidea/shared'
import type { ChannelRuntime } from '../types.js'
import {
  type DebugCallInput,
  debugChatMaxTokens,
  makeDebugResult,
} from '../debug-shared.js'
import {
  awaitApimartTaskResult,
  chatCompletions,
  imageGenerations,
  videoGenerations,
  type ApimartHttpConfig,
} from './http.js'

function cfgOf(runtime: ChannelRuntime): ApimartHttpConfig | null {
  if (!runtime.apiKey) return null
  return {
    baseUrl: runtime.baseUrl,
    apiKey: runtime.apiKey,
    outbound: runtime.outbound,
  }
}

/**
 * Submit → poll `/v1/tasks/{id}` until done/fail/timeout (Shore-aligned).
 * Shares `awaitApimartTaskResult` with the job adapter.
 */
async function awaitApimartTask(params: {
  cfg: ApimartHttpConfig
  created: unknown
  startedAt: number
  timeoutMs: number
  channelId: 'apimart'
  modelKey: string
  modality: DebugCallInput['modality']
  label: string
}): Promise<AdminModelDebugResult> {
  const {
    cfg,
    created,
    startedAt,
    timeoutMs,
    channelId,
    modelKey,
    modality,
    label,
  } = params

  try {
    const { taskId, payload } = await awaitApimartTaskResult({
      cfg,
      created,
      timeoutMs,
      startedAt,
    })
    return makeDebugResult({
      ok: true,
      startedAt,
      channelId,
      modelKey,
      modality,
      summary: `${label} 任务完成 · taskId=${taskId}`,
      payload,
      upstreamStatus: 200,
      taskId,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : `${label} 失败`
    // Soft-ack without taskId — preserve previous debug UX.
    if (message.includes('未返回 taskId')) {
      return makeDebugResult({
        ok: true,
        startedAt,
        channelId,
        modelKey,
        modality,
        summary: `${label} 已提交（无 taskId）`,
        payload: created,
        upstreamStatus: 200,
      })
    }
    return makeDebugResult({
      ok: false,
      startedAt,
      channelId,
      modelKey,
      modality,
      summary: message,
      payload: created,
      upstreamStatus: 200,
    })
  }
}

export async function apimartDebugCall(
  runtime: ChannelRuntime,
  input: DebugCallInput,
): Promise<AdminModelDebugResult> {
  const startedAt = Date.now()
  const channelId = 'apimart' as const
  const cfg = cfgOf(runtime)
  if (!cfg) {
    return makeDebugResult({
      ok: false,
      startedAt,
      channelId,
      modelKey: input.modelKey,
      modality: input.modality,
      summary: 'API key not configured',
    })
  }

  try {
    if (input.modality === 'text') {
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
    }

    if (input.modality === 'image') {
      // APIMart: `size` is aspect ratio (or exact pixels); `resolution` is tier.
      // Never invent OpenAI-style 512x512 — omit when client sent nothing.
      const imageBody: Record<string, unknown> = {
        model: input.modelKey,
        prompt: input.prompt,
        n: 1,
      }
      if (input.size) imageBody.size = input.size
      else if (input.aspect) imageBody.size = input.aspect
      if (input.resolution) imageBody.resolution = input.resolution
      if (input.seed != null) imageBody.seed = input.seed
      const created = await imageGenerations(cfg, imageBody)
      return awaitApimartTask({
        cfg,
        created,
        startedAt,
        timeoutMs: input.timeoutMs,
        channelId,
        modelKey: input.modelKey,
        modality: input.modality,
        label: 'image',
      })
    }

    if (input.modality === 'video') {
      // APIMart Seedance/Wan: `size` = aspect enum; `resolution` = tier
      // (480p/720p/1080p — never invent 4k). `aspect_ratio` is accepted as alias.
      // Audio: Seedance uses generate_audio (alias audio); Wan docs use audio.
      const videoBody: Record<string, unknown> = {
        model: input.modelKey,
        prompt: input.prompt,
      }
      const size =
        input.size ??
        (input.aspect && !/^\d+x\d+$/i.test(input.aspect)
          ? input.aspect
          : undefined)
      if (size) {
        videoBody.size = size
        videoBody.aspect_ratio = size
      }
      if (input.resolution) videoBody.resolution = input.resolution
      if (input.duration != null) videoBody.duration = input.duration
      if (typeof input.generateAudio === 'boolean') {
        videoBody.generate_audio = input.generateAudio
        videoBody.audio = input.generateAudio
      }
      const created = await videoGenerations(cfg, videoBody)
      return awaitApimartTask({
        cfg,
        created,
        startedAt,
        timeoutMs: input.timeoutMs,
        channelId,
        modelKey: input.modelKey,
        modality: input.modality,
        label: 'video',
      })
    }

    return makeDebugResult({
      ok: false,
      startedAt,
      channelId,
      modelKey: input.modelKey,
      modality: input.modality,
      summary: `APIMart 暂无独立 ${input.modality} 调试路径`,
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
