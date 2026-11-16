import {
  EFFECT_STILL_SWAP_MODEL_KEY,
  parseModelStudioJobInput,
  type ModelStudioJobInput,
} from '@vertexidea/shared'
import { newId } from '../../../infra/ids.js'
import { withMediaIngest } from '../../../infra/media-ingest.js'
import {
  awaitApimartTaskResult,
  imageGenerations,
  type ApimartHttpConfig,
} from '../../channels/apimart/http.js'
import {
  clampTimeoutMs,
  extractMediaUrls,
} from '../../channels/debug-shared.js'
import {
  fetchViaProxy,
  mapProxyBodyError,
} from '../../channels/egress/proxy-fetch.js'
import type { ProviderOutput } from '../../providers/port.js'
import type { ModelStudioBuiltPrompt } from '../prompts/model-studio.js'
import { writeModelStudioStillPrompts } from '../recognition/model-studio.js'
import { finishModelWhiteStill } from './model-white.js'
import type {
  GenerationPipeline,
  GenerationPipelineContext,
} from '../types.js'

async function resolveApimartCfg(
  ctx: GenerationPipelineContext,
): Promise<ApimartHttpConfig> {
  const rt = await ctx.channels.resolveRuntime('apimart')
  if (!rt?.enabled || !rt.apiKey) {
    throw new Error('apimart 通道未启用或缺少密钥')
  }
  await ctx.channels.assertRoutable({
    channelId: 'apimart',
    modelKey: EFFECT_STILL_SWAP_MODEL_KEY,
  })
  return {
    baseUrl: rt.baseUrl,
    apiKey: rt.apiKey,
    proxyUrl: rt.proxyUrl,
  }
}

async function resolveDeepseekCfg(ctx: GenerationPipelineContext) {
  const rt = await ctx.channels.resolveRuntime('deepseek')
  if (!rt?.enabled || !rt.apiKey) {
    throw new Error('deepseek 通道未启用或缺少密钥')
  }
  await ctx.channels.assertChannelLive('deepseek')
  return {
    baseUrl: rt.baseUrl,
    apiKey: rt.apiKey,
    proxyUrl: rt.proxyUrl,
  }
}

async function downloadMedia(
  remoteUrl: string,
  proxyUrl: string | null,
): Promise<Buffer> {
  const res = await fetchViaProxy(remoteUrl, { method: 'GET' }, proxyUrl)
  if (!res.ok) throw new Error(`下载上游媒体失败 (${res.status})`)
  try {
    return Buffer.from(await res.arrayBuffer())
  } catch (err) {
    throw mapProxyBodyError(err, '下载上游媒体失败')
  }
}

async function runApimartTextImage(params: {
  cfg: ApimartHttpConfig
  prompt: string
  resolution: string
}): Promise<{ taskId: string; imageUrl: string }> {
  const created = await imageGenerations(params.cfg, {
    model: EFFECT_STILL_SWAP_MODEL_KEY,
    prompt: params.prompt,
    n: 1,
    size: '2:3',
    resolution: params.resolution,
  })
  const { taskId, payload } = await awaitApimartTaskResult({
    cfg: params.cfg,
    created,
    timeoutMs: clampTimeoutMs(undefined, 'image'),
  })
  const urls = extractMediaUrls(payload, 'image')
  if (urls.length === 0) {
    throw new Error(`APIMart 图片任务完成但无可用 URL · taskId=${taskId}`)
  }
  return { taskId, imageUrl: urls[0]! }
}

async function renderModelStudioStill(
  ctx: GenerationPipelineContext,
  input: ModelStudioJobInput,
  built: ModelStudioBuiltPrompt,
  index: number,
  cfg: ApimartHttpConfig,
): Promise<{ output: ProviderOutput; taskId: string }> {
  const { taskId, imageUrl } = await runApimartTextImage({
    cfg,
    prompt: built.prompt,
    resolution: input.resolution,
  })
  const output = await withMediaIngest(async () => {
    const raw = await downloadMedia(imageUrl, cfg.proxyUrl ?? null)
    const finished = await finishModelWhiteStill(raw)
    const outId = newId('out')
    const objectKey = `${ctx.orgId}/${ctx.projectId}/jobs/${ctx.jobId}/${outId}.jpg`
    const put = await ctx.objects.put({
      key: objectKey,
      body: finished,
      contentType: 'image/jpeg',
    })
    return {
      id: outId,
      kind: 'image' as const,
      url: imageUrl,
      objectKey: put.key,
      bucket: put.bucket,
      mimeType: 'image/jpeg',
      meta: {
        role: 'model-studio',
        label: built.label,
        poseName: built.poseName,
        index,
      },
    }
  })
  return { taskId, output }
}

export const modelStudioPipeline: GenerationPipeline = {
  id: 'model_studio',
  features: ['model-studio'],

  async execute(ctx: GenerationPipelineContext) {
    const input = parseModelStudioJobInput(ctx.input)
    const deepseekCfg = await resolveDeepseekCfg(ctx)
    const cfg = await resolveApimartCfg(ctx)

    await ctx.onEvent({ type: 'progress', progress: 5, message: '撰写提示词' })
    const stills = await writeModelStudioStillPrompts(input, {
      cfg: deepseekCfg,
    })

    const outputs: ProviderOutput[] = []
    const taskIds: string[] = []
    for (let index = 0; index < stills.length; index++) {
      const base = 10 + Math.round((index / stills.length) * 80)
      await ctx.onEvent({
        type: 'progress',
        progress: base,
        message: `生成第 ${index + 1}/${stills.length} 张`,
      })
      const rendered = await renderModelStudioStill(
        ctx,
        input,
        stills[index]!,
        index,
        cfg,
      )
      outputs.push(rendered.output)
      taskIds.push(rendered.taskId)
    }
    await ctx.onEvent({ type: 'done', progress: 100, outputs })
    return { outputs, providerRef: `apimart:${taskIds.join(',')}` }
  },
}
