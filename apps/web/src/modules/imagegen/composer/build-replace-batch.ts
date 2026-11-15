/**
 * Shared batch item builder for 商品替换套图芯片 and product-set workspace.
 * Estimate count via countProductSetMatrixJobs; units via expandReplaceEffectJobs.
 */
import {
  countProductSetMatrixJobs,
  expandReplaceEffectJobs,
  type EffectgenJobInput,
  type EffectgenSwapMode,
  type JobSourceLabel,
} from '@vertexidea/shared'

export type BuildReplaceBatchInput = {
  effectUrls: string[]
  effectObjectKeys?: (string | null)[]
  productImageUrls: string[]
  productImageObjectKeys?: (string | null)[]
  modelImageUrls?: string[]
  modelImageObjectKeys?: (string | null)[]
  garmentImageUrls?: string[]
  garmentImageObjectKeys?: (string | null)[]
  backgroundImageUrls?: string[]
  backgroundImageObjectKeys?: (string | null)[]
  resolution?: string
  ratio?: string
  swapMode?: EffectgenSwapMode
  userPrompt?: string
  sourceLabels?: JobSourceLabel[]
  feature?: EffectgenJobInput['feature']
}

export function countReplaceBatchJobs(effectUrlCount: number): number {
  return countProductSetMatrixJobs({
    productCount: effectUrlCount >= 1 ? 1 : 0,
    effectCount: effectUrlCount,
  })
}

export function buildReplaceBatchItems(
  input: BuildReplaceBatchInput,
): Array<{ input: EffectgenJobInput }> {
  return expandReplaceEffectJobs(input).map((unit) => ({ input: unit }))
}
