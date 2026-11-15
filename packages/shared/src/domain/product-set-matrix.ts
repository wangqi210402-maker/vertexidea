/**
 * Product-set matrix helpers — shore-aligned product × effect expansion.
 * Pure; no I/O. Used by web estimate / submit and unit tests.
 */

import type { EffectgenJobInput, EffectgenSwapMode } from './effectgen.js'
import type { JobSourceLabel } from './job-display-name.js'

export type ProductSetMatrixGroup = {
  productCount: number
  effectCount: number
}

/**
 * Job count for multi-group product × effect selection.
 * Each group expands independently (no cross-group merge / dedupe).
 */
export function countProductSetMatrixJobs(input: {
  groups?: ProductSetMatrixGroup[]
  productCount?: number
  effectCount?: number
}): number {
  if (Array.isArray(input.groups) && input.groups.length > 0) {
    let jobs = 0
    for (const group of input.groups) {
      const productCount = Math.max(0, group.productCount)
      const effectCount = Math.max(0, group.effectCount)
      if (productCount >= 1 && effectCount >= 1) {
        jobs += productCount * effectCount
      }
    }
    return jobs
  }

  const productCount = Math.max(0, input.productCount ?? 0)
  const effectCount = Math.max(0, input.effectCount ?? 0)
  if (productCount < 1 || effectCount < 1) return 0
  return productCount * effectCount
}

export type ProductSetMatrixPair<P, S> = {
  product: P
  scene: S
  groupIndex: number
}

/** Cartesian product within each group; groups append in order. */
export function expandProductSetMatrix<P, S>(groups: Array<{
  products: P[]
  scenes: S[]
}>): ProductSetMatrixPair<P, S>[] {
  const out: ProductSetMatrixPair<P, S>[] = []
  groups.forEach((group, groupIndex) => {
    for (const product of group.products) {
      for (const scene of group.scenes) {
        out.push({ product, scene, groupIndex })
      }
    }
  })
  return out
}

export type ExpandReplaceEffectJobsInput = {
  /** One unit per URL; each becomes `effectImageUrls: [url]`. */
  effectUrls: string[]
  /** Parallel to `effectUrls` (durable keys for job detail). */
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

/**
 * Degenerate matrix for 商品替换套图芯片: 1 product attachment × N scenes.
 * Keeps effectgen contract (exactly one effect URL per unit).
 */
export function expandReplaceEffectJobs(
  input: ExpandReplaceEffectJobsInput,
): EffectgenJobInput[] {
  const effectPairs = zipUrlKeys(input.effectUrls, input.effectObjectKeys)
  if (effectPairs.length < 1) return []

  const productPairs = zipUrlKeys(
    input.productImageUrls,
    input.productImageObjectKeys,
  )
  const productImageUrls = productPairs.map((p) => p.url)
  const productImageObjectKeys = keysOrOmit(productPairs)

  const modelPairs = zipUrlKeys(
    input.modelImageUrls,
    input.modelImageObjectKeys,
  )
  const garmentPairs = zipUrlKeys(
    input.garmentImageUrls,
    input.garmentImageObjectKeys,
  )
  const backgroundPairs = zipUrlKeys(
    input.backgroundImageUrls,
    input.backgroundImageObjectKeys,
  )
  const modelImageUrls = urlsOrOmit(modelPairs)
  const garmentImageUrls = urlsOrOmit(garmentPairs)
  const backgroundImageUrls = urlsOrOmit(backgroundPairs)
  const modelImageObjectKeys = keysOrOmit(modelPairs)
  const garmentImageObjectKeys = keysOrOmit(garmentPairs)
  const backgroundImageObjectKeys = keysOrOmit(backgroundPairs)

  const userPrompt = input.userPrompt?.trim() || undefined
  const sourceLabels =
    input.sourceLabels && input.sourceLabels.length > 0
      ? input.sourceLabels
      : undefined

  return effectPairs.map((effect) => ({
    feature: input.feature ?? 'effect',
    effectImageUrls: [effect.url],
    ...(effect.key
      ? { effectImageObjectKeys: [effect.key] }
      : {}),
    productImageUrls,
    ...(productImageObjectKeys
      ? { productImageObjectKeys }
      : {}),
    ...(modelImageUrls ? { modelImageUrls } : {}),
    ...(modelImageObjectKeys ? { modelImageObjectKeys } : {}),
    ...(garmentImageUrls ? { garmentImageUrls } : {}),
    ...(garmentImageObjectKeys ? { garmentImageObjectKeys } : {}),
    ...(backgroundImageUrls ? { backgroundImageUrls } : {}),
    ...(backgroundImageObjectKeys ? { backgroundImageObjectKeys } : {}),
    resolution: input.resolution,
    ratio: input.ratio,
    ...(input.swapMode ? { swapMode: input.swapMode } : {}),
    count: 1,
    ...(userPrompt ? { userPrompt } : {}),
    ...(sourceLabels ? { sourceLabels } : {}),
  }))
}

type UrlKeyPair = { url: string; key: string | null }

function zipUrlKeys(
  urls: string[] | undefined,
  keys: (string | null)[] | undefined,
): UrlKeyPair[] {
  if (!urls || urls.length === 0) return []
  const out: UrlKeyPair[] = []
  urls.forEach((raw, i) => {
    const url = raw.trim()
    if (!url) return
    const k = keys?.[i]
    out.push({
      url,
      key: typeof k === 'string' && k.trim() ? k.trim() : null,
    })
  })
  return out
}

function urlsOrOmit(pairs: UrlKeyPair[]): string[] | undefined {
  if (pairs.length === 0) return undefined
  return pairs.map((p) => p.url)
}

function keysOrOmit(pairs: UrlKeyPair[]): (string | null)[] | undefined {
  if (pairs.length === 0) return undefined
  if (!pairs.some((p) => p.key)) return undefined
  return pairs.map((p) => p.key)
}
