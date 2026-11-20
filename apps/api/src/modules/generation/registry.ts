import { buyerShowPipeline } from './pipelines/buyer-show.js'
import { effectPipeline } from './pipelines/effect.js'
import { bootsPipeline } from './pipelines/boots.js'
import { modelStudioPipeline } from './pipelines/model-studio.js'
import { modelWhitePipeline } from './pipelines/model-white.js'
import { replicatePipeline } from './pipelines/replicate.js'
import { whiteBgPipeline } from './pipelines/white-bg.js'
import { videogenShoeSwapPipeline } from './pipelines/videogen-shoe-swap.js'
import type { GenerationPipeline } from './types.js'

const PIPELINES: readonly GenerationPipeline[] = [
  effectPipeline,
  bootsPipeline,
  whiteBgPipeline,
  modelWhitePipeline,
  buyerShowPipeline,
  modelStudioPipeline,
  videogenShoeSwapPipeline,
  replicatePipeline,
]

/**
 * Resolve module feature → pipeline.
 * Unknown features throw a clear validation-style error.
 */
export function getPipeline(
  feature: string,
  moduleId?: string,
): GenerationPipeline {
  const key = (
    feature ||
    (moduleId === 'videogen' || moduleId === 'replicate' ? 'generate' : 'effect')
  ).trim()
  const found = PIPELINES.find((p) => {
    if (moduleId === 'videogen') {
      return p.id === 'videogen_shoe_swap' && p.features.includes(key)
    }
    if (moduleId === 'replicate') {
      return p.id === 'replicate' && p.features.includes(key)
    }
    if (moduleId === 'effectgen' || !moduleId) {
      return p.id !== 'videogen_shoe_swap' && p.id !== 'replicate' && p.features.includes(key)
    }
    return p.features.includes(key)
  })
  if (!found) {
    throw new Error(
      moduleId === 'videogen'
        ? `videogen 未知 feature=${feature}（支持: generate；creative 走模型直出）`
        : moduleId === 'replicate'
          ? `replicate 未知 feature=${feature}（支持: generate | recognize）`
          : `effectgen 未知 feature=${feature}（支持: effect | boots | white-bg | model-white | buyer-show | model-studio）`,
    )
  }
  return found
}

export function listPipelines(): readonly GenerationPipeline[] {
  return PIPELINES
}
