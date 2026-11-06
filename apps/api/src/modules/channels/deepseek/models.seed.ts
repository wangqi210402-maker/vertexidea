import type { ChannelSeed } from '../types.js'

export const DEEPSEEK_SEED: ChannelSeed = {
  id: 'deepseek',
  title: 'DeepSeek',
  baseUrl: 'https://api.deepseek.com',
  models: [
    {
      modelKey: 'deepseek-flash',
      label: 'DeepSeek Flash',
      modality: 'text',
      defaultPoints: 1,
      capabilities: { vision: true, thinking: true },
      sort: 10,
    },
  ],
}
