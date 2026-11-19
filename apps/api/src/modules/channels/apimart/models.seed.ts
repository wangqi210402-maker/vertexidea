import type { ChannelSeed } from '../types.js'
import {
  CAPS_GPT_IMAGE_25,
  CAPS_GPT_IMAGE_26,
  CAPS_NANO_BANANA_2,
  CAPS_NANO_BANANA_21,
  CAPS_SEEDANCE_25_APIMART,
  CAPS_SEEDREAM_50_PRO_APIMART,
  CAPS_SEEDREAM_55_APIMART,
  CAPS_WAN30_VIDEO_APIMART,
} from '@vertexidea/shared'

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
      capabilities: { ...CAPS_NANO_BANANA_2 },
      sort: 10,
    },
    {
      modelKey: 'gemini-nano-banana-2.1',
      label: 'Nano Banana 2.1',
      modality: 'image',
      defaultPoints: 1,
      capabilities: { ...CAPS_NANO_BANANA_21 },
      sort: 20,
    },
    {
      modelKey: 'gpt-image-2.5-flare',
      label: 'GPT Image 2.5 Flare',
      modality: 'image',
      defaultPoints: 2,
      capabilities: { ...CAPS_GPT_IMAGE_25 },
      sort: 30,
    },
    {
      modelKey: 'gpt-image-2.5-sunburst',
      label: 'GPT Image 2.5 Sunburst',
      modality: 'image',
      defaultPoints: 2,
      capabilities: { ...CAPS_GPT_IMAGE_25 },
      sort: 40,
    },
    {
      // docs.apimart.ai GPT-Image-2.6 — speed default
      modelKey: 'gpt-image-2.6-flare',
      label: 'GPT Image 2.6 Flare',
      modality: 'image',
      defaultPoints: 2,
      capabilities: { ...CAPS_GPT_IMAGE_26 },
      sort: 44,
    },
    {
      // Same family. Detail and edit consistency.
      modelKey: 'gpt-image-2.6-sunburst',
      label: 'GPT Image 2.6 Sunburst',
      modality: 'image',
      defaultPoints: 2,
      capabilities: { ...CAPS_GPT_IMAGE_26 },
      sort: 46,
    },
    {
      modelKey: 'seedream-5-0-pro',
      label: 'Seedream 5.0 Pro',
      modality: 'image',
      defaultPoints: 2,
      capabilities: { ...CAPS_SEEDREAM_50_PRO_APIMART },
      sort: 50,
    },
    {
      // docs.apimart.ai Seedream 5.5 — n must be 1, default size 2K
      modelKey: 'seedream-5-5',
      label: 'Seedream 5.5',
      modality: 'image',
      defaultPoints: 2,
      capabilities: { ...CAPS_SEEDREAM_55_APIMART },
      sort: 52,
    },
    {
      modelKey: 'wan3.0-video',
      label: 'Wan 3.0',
      modality: 'video',
      // Per second. A 5s clip stays near the previous 20-point per-call price.
      defaultPoints: 4,
      // 开声音 / Prime 档都是同模型上的选项，不是额外目录行。
      // 上游 request 的 model 字段：standard → wan3.0-video；prime → wan3.0-video-prime
      capabilities: {
        ...CAPS_WAN30_VIDEO_APIMART,
        qualityTiers: [
          { id: 'standard', upstreamModel: 'wan3.0-video', points: 20 },
          { id: 'prime', upstreamModel: 'wan3.0-video-prime', points: 30 },
        ],
      },
      sort: 10,
    },
    {
      // docs.apimart.ai …/videos/seedance-2-5/generation — fixed model id
      modelKey: 'seedance-2.5',
      label: 'Seedance 2.5',
      modality: 'video',
      // Per second. A 5s clip stays near the previous 30-point per-call price.
      defaultPoints: 6,
      capabilities: { ...CAPS_SEEDANCE_25_APIMART },
      sort: 20,
    },
  ],
}
