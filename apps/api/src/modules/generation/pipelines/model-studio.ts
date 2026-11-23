import {
  MODEL_STUDIO_IMAGE_MODEL_KEY,
  modelStudioImageRequest,
  type ModelStudioJobInput,
} from '@vertexidea/shared'
import { newId } from '../../../infra/ids.js'
import { finalizeObjectKey } from '../../../infra/media-ext.js'
import { withMediaIngest } from '../../../infra/media-ingest.js'
import {
  awaitApimartTaskResult,
  imageGenerations,
  type ApimartHttpConfig,
} from '../../channels/apimart/http.js'
import { extractMediaUrls } from '../../channels/debug-shared.js'
import type { InboundClient } from '../../channels/egress/inbound.js'
import type { ProviderOutput } from '../../providers/port.js'
import type { ModelStudioBuiltPrompt } from '../prompts/model-studio.js'
import { writeModelStudioStillPrompts } from '../recognition/model-studio.js'
import type {
  GenerationPipeline,
  GenerationPipelineContext,
} from '../types.js'

async function resolveApimartCfg(
  ctx: GenerationPipelineContext,
): Promise<ApimartHttpConfig & { inbound: InboundClient }> {
  const rt = await ctx.channels.resolveRuntime('apimart')
  if (!rt?.enabled || !rt.apiKey) {
    throw new Error('apimart 通道未启用或缺少密钥')
  }
  await ctx.channels.assertRoutable({
    channelId: 'apimart',
    modelKey: MODEL_STUDIO_IMAGE_MODEL_KEY,
  })
  return {
    baseUrl: rt.baseUrl,
    apiKey: rt.apiKey,
    outbound: rt.outbound,
    inbound: rt.inbound,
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
    outbound: rt.outbound,
  }
}

async function runApimartTextImage(params: {
  cfg: ApimartHttpConfig
  prompt: string
  resolution: string
}): Promise<{ taskId: string; imageUrl: string }> {
  // Ext Sunburst on the wire. Cost and routing stay on gpt-image-2.6-sunburst.
  const body = modelStudioImageRequest(params.prompt, params.resolution)
  const created = await imageGenerations(params.cfg, body)
  const { taskId, payload } = await awaitApimartTaskResult({
    cfg: params.cfg,
    created,
  })
  const urls = extractMediaUrls(payload, 'image')
  if (urls.length === 0) {
    throw new Error(`APIMart 图片任务完成但无可用 URL · taskId=${taskId}`)
  }
  return { taskId, imageUrl: urls[0]! }
}

export async function prepareModelStudioStills(
  ctx: GenerationPipelineContext,
  input: ModelStudioJobInput,
): Promise<ModelStudioBuiltPrompt[]> {
  const deepseekCfg = await resolveDeepseekCfg(ctx)
  return writeModelStudioStillPrompts(input, { cfg: deepseekCfg })
}

export async function renderModelStudioStill(
  ctx: GenerationPipelineContext,
  input: ModelStudioJobInput,
  built: ModelStudioBuiltPrompt,
  index: number,
): Promise<{ output: ProviderOutput; taskId: string }> {
  const cfg = await resolveApimartCfg(ctx)
  const { taskId, imageUrl } = await runApimartTextImage({
    cfg,
    prompt: built.prompt,
    resolution: input.resolution,
  })
  const output = await withMediaIngest(async () => {
    const { body, mimeType } = await cfg.inbound.download(imageUrl, {
      fallback: 'image',
    })
    const outId = newId('out')
    const objectKey = finalizeObjectKey(
      `${ctx.orgId}/${ctx.projectId}/jobs/${ctx.jobId}/${outId}`,
      mimeType,
      'image',
    )
    const put = await ctx.objects.put({
      key: objectKey,
      body,
      contentType: mimeType,
    })
    return {
      id: outId,
      kind: 'image' as const,
      url: imageUrl,
      objectKey: put.key,
      bucket: put.bucket,
      mimeType,
      meta: {
        role: 'model-studio',
        label: built.label,
        poseName: built.poseName,
        index,
        taskId,
        prompt: built.prompt,
        request: modelStudioImageRequest(built.prompt, input.resolution),
      },
    }
  })
  return { taskId, output }
}

export const modelStudioPipeline: GenerationPipeline = {
  id: 'model_studio',
  features: ['model-studio'],

  async execute(_ctx: GenerationPipelineContext) {
    throw new Error('虚拟模特按张进入队列，不在单个任务里并发生成')
  },
}
