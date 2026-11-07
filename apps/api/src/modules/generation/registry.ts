import { effectPipeline } from './pipelines/effect.js'
import { bootsPipeline } from './pipelines/boots.js'
import type { GenerationPipeline } from './types.js'

const PIPELINES: readonly GenerationPipeline[] = [
  effectPipeline,
  bootsPipeline,
]

/**
 * Resolve effectgen feature → pipeline.
 * Unknown features throw a clear validation-style error.
 */
export function getPipeline(feature: string): GenerationPipeline {
  const key = (feature || 'effect').trim()
  const found = PIPELINES.find((p) => p.features.includes(key))
  if (!found) {
    throw new Error(
      `effectgen 未知 feature=${feature}（支持: effect | boots）`,
    )
  }
  return found
}

export function listPipelines(): readonly GenerationPipeline[] {
  return PIPELINES
}
