import type { GenerationPipeline, GenerationPipelineContext } from '../types.js'

/**
 * Boots shaft-height pipeline — stub slot only this phase.
 * Full boots execution is deferred; create/worker must surface a clear error.
 */
export const bootsPipeline: GenerationPipeline = {
  id: 'stub',
  features: ['boots'],
  async execute(_ctx: GenerationPipelineContext) {
    throw new Error(
      'effectgen feature=boots 尚未启用（本期仅 stub 槽位；请使用 feature=effect）',
    )
  },
}
