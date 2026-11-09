/**
 * Product-set matrix helpers — shore-aligned product × effect expansion.
 * Pure; no I/O. Used by web estimate / submit and unit tests.
 */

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
