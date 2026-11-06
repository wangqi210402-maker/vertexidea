import type { ChannelSeed } from '../types.js'

export const APIMART_SEED: ChannelSeed = {
  id: 'apimart',
  title: 'APIMart',
  baseUrl: 'https://api.apimart.ai',
  settings: {
    requiresOverseasNetwork: true,
    networkHint: '需海外网络可达 api.apimart.ai；本机/服务器无出境线路时检测与调用会失败',
  },
  models: [
    {
      modelKey: 'gpt-6-luna',
      label: 'GPT-6 Luna',
      modality: 'text',
      defaultPoints: 2,
      capabilities: { vision: true },
      sort: 10,
    },
    {
      modelKey: 'gemini-4-argon',
      label: 'Gemini 4 Argon',
      modality: 'text',
      defaultPoints: 3,
      capabilities: { vision: true, videoUnderstand: true },
      sort: 20,
    },
    {
      modelKey: 'gemini-3.1-flash-image-preview',
      label: 'Nano Banana 2',
      modality: 'image',
      defaultPoints: 1,
      sort: 10,
    },
    {
      modelKey: 'gemini-nano-banana-2.1',
      label: 'Nano Banana 2.1',
      modality: 'image',
      defaultPoints: 1,
      sort: 20,
    },
    {
      modelKey: 'gpt-image-2.5-flare',
      label: 'GPT Image 2.5 Flare',
      modality: 'image',
      defaultPoints: 2,
      sort: 30,
    },
    {
      modelKey: 'gpt-image-2.5-sunburst',
      label: 'GPT Image 2.5 Sunburst',
      modality: 'image',
      defaultPoints: 2,
      sort: 40,
    },
    {
      modelKey: 'seedream-5-0-pro',
      label: 'Seedream 5.0 Pro',
      modality: 'image',
      defaultPoints: 2,
      sort: 50,
    },
    {
      modelKey: 'wan3.0-video',
      label: 'Wan 3.0',
      modality: 'video',
      defaultPoints: 20,
      // 开声音 / Prime 档都是同模型上的选项，不是额外目录行。
      // 上游 request 的 model 字段：standard → wan3.0-video；prime → wan3.0-video-prime
      capabilities: {
        generateAudio: true,
        qualityTiers: [
          { id: 'standard', upstreamModel: 'wan3.0-video', points: 20 },
          { id: 'prime', upstreamModel: 'wan3.0-video-prime', points: 30 },
        ],
      },
      sort: 10,
    },
  ],
}
