import type { AdminModelDebugResult } from '@vertexidea/shared'
import type { ChannelRuntime } from '../types.js'
import {
  type DebugCallInput,
  debugChatMaxTokens,
  extractTaskId,
  makeDebugResult,
} from '../debug-shared.js'
import {
  chatCompletions,
  geminiGenerateContent,
  imageGenerations,
  klingMultiImage2Video,
  seedanceCreateTask,
  seedreamImages,
  type QixingHttpConfig,
} from './http.js'

function cfgOf(runtime: ChannelRuntime): QixingHttpConfig | null {
  if (!runtime.apiKey) return null
  return {
    baseUrl: runtime.baseUrl,
    apiKey: runtime.apiKey,
    proxyUrl: runtime.proxyUrl,
  }
}

function isGeminiKey(modelKey: string): boolean {
  return /gemini/i.test(modelKey)
}

function isSeedreamKey(modelKey: string): boolean {
  return /seedream|qwen-image/i.test(modelKey)
}

function isSeedanceKey(modelKey: string): boolean {
  return /seedance/i.test(modelKey)
}

function isKlingKey(modelKey: string): boolean {
  return /kling/i.test(modelKey)
}

export async function qixingDebugCall(
  runtime: ChannelRuntime,
  input: DebugCallInput,
): Promise<AdminModelDebugResult> {
  const startedAt = Date.now()
  const channelId = 'qixing' as const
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
      if (isGeminiKey(input.modelKey)) {
        const contents = input.messages
          .filter((m) => m.role !== 'system')
          .map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }],
          }))
        const systemText = input.messages
          .filter((m) => m.role === 'system')
          .map((m) => m.content)
          .join('\n')
          .trim()
        const geminiBody: Record<string, unknown> = {
          contents:
            contents.length > 0
              ? contents
              : [{ role: 'user', parts: [{ text: input.prompt }] }],
          generationConfig: {
            maxOutputTokens: debugChatMaxTokens(input.messages),
          },
        }
        if (systemText) {
          geminiBody.systemInstruction = {
            parts: [{ text: systemText }],
          }
        }
        const payload = await geminiGenerateContent(
          cfg,
          input.modelKey,
          geminiBody,
        )
        return makeDebugResult({
          ok: true,
          startedAt,
          channelId,
          modelKey: input.modelKey,
          modality: input.modality,
          summary: 'gemini generateContent 成功',
          payload,
          upstreamStatus: 200,
        })
      }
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
      if (isSeedreamKey(input.modelKey)) {
        // Ark Seedream: `size` = resolution tier or WxH; no aspect_ratio field.
        const seedreamBody: Record<string, unknown> = {
          model: input.modelKey,
          prompt: input.prompt,
          response_format: 'url',
        }
        if (input.size) seedreamBody.size = input.size
        else if (input.resolution) seedreamBody.size = input.resolution
        if (input.seed != null) seedreamBody.seed = input.seed
        const payload = await seedreamImages(cfg, seedreamBody)
        return makeDebugResult({
          ok: true,
          startedAt,
          channelId,
          modelKey: input.modelKey,
          modality: input.modality,
          summary: 'seedream images 成功',
          payload,
          upstreamStatus: 200,
        })
      }
      if (isGeminiKey(input.modelKey)) {
        // generateContent path does not yet map size/resolution.
        const payload = await geminiGenerateContent(cfg, input.modelKey, {
          contents: [{ role: 'user', parts: [{ text: input.prompt }] }],
        })
        return makeDebugResult({
          ok: true,
          startedAt,
          channelId,
          modelKey: input.modelKey,
          modality: input.modality,
          summary: 'gemini image 路径成功',
          payload,
          upstreamStatus: 200,
        })
      }
      // GPT-Image-compatible OpenAI path: prefer APIMart-style size=aspect + resolution.
      const imageBody: Record<string, unknown> = {
        model: input.modelKey,
        prompt: input.prompt,
        n: 1,
      }
      if (input.size) imageBody.size = input.size
      else if (input.aspect) imageBody.size = input.aspect
      if (input.resolution) imageBody.resolution = input.resolution
      if (input.seed != null) imageBody.seed = input.seed
      const payload = await imageGenerations(cfg, imageBody)
      return makeDebugResult({
        ok: true,
        startedAt,
        channelId,
        modelKey: input.modelKey,
        modality: input.modality,
        summary: 'image generations 成功',
        payload,
        upstreamStatus: 200,
      })
    }

    if (input.modality === 'video') {
      if (isSeedanceKey(input.modelKey)) {
        const seedanceBody: Record<string, unknown> = {
          model: input.modelKey,
          content: [{ type: 'text', text: input.prompt }],
        }
        if (input.aspect) seedanceBody.ratio = input.aspect
        if (input.duration != null) seedanceBody.duration = input.duration
        if (input.generateAudio === true) seedanceBody.generate_audio = true
        const created = await seedanceCreateTask(cfg, seedanceBody)
        const taskId = extractTaskId(created)
        return makeDebugResult({
          ok: true,
          startedAt,
          channelId,
          modelKey: input.modelKey,
          modality: input.modality,
          summary: taskId
            ? `seedance 任务已创建 · taskId=${taskId}`
            : 'seedance 任务已创建',
          payload: created,
          upstreamStatus: 200,
          taskId,
        })
      }
      if (isKlingKey(input.modelKey)) {
        const klingBody: Record<string, unknown> = {
          model_name: input.modelKey,
          prompt: input.prompt,
        }
        if (input.aspect) klingBody.aspect_ratio = input.aspect
        if (input.duration != null) klingBody.duration = String(input.duration)
        const created = await klingMultiImage2Video(cfg, klingBody)
        const taskId = extractTaskId(created)
        return makeDebugResult({
          ok: true,
          startedAt,
          channelId,
          modelKey: input.modelKey,
          modality: input.modality,
          summary: taskId
            ? `kling 任务已创建 · taskId=${taskId}`
            : 'kling 调用已返回',
          payload: created,
          upstreamStatus: 200,
          taskId,
        })
      }
      return makeDebugResult({
        ok: false,
        startedAt,
        channelId,
        modelKey: input.modelKey,
        modality: input.modality,
        summary: `奇星未识别的视频模型路由: ${input.modelKey}`,
      })
    }

    if (input.modality === 'audio') {
      const wantAudio =
        input.generateAudio !== false &&
        input.capabilities.generateAudio === true &&
        isSeedanceKey(input.modelKey)
      if (wantAudio) {
        const seedanceBody: Record<string, unknown> = {
          model: input.modelKey,
          content: [{ type: 'text', text: input.prompt }],
          generate_audio: true,
        }
        if (input.aspect) seedanceBody.ratio = input.aspect
        if (input.duration != null) seedanceBody.duration = input.duration
        const created = await seedanceCreateTask(cfg, seedanceBody)
        const taskId = extractTaskId(created)
        return makeDebugResult({
          ok: true,
          startedAt,
          channelId,
          modelKey: input.modelKey,
          modality: input.modality,
          summary: taskId
            ? `带声音视频任务已创建 · taskId=${taskId}`
            : '带声音视频任务已创建',
          payload: created,
          upstreamStatus: 200,
          taskId,
        })
      }
      return makeDebugResult({
        ok: false,
        startedAt,
        channelId,
        modelKey: input.modelKey,
        modality: input.modality,
        summary: '该模型无独立音频上游；请用视频 Tab 并开启 generateAudio 能力',
      })
    }

    return makeDebugResult({
      ok: false,
      startedAt,
      channelId,
      modelKey: input.modelKey,
      modality: input.modality,
      summary: `不支持的模态 ${input.modality}`,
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
