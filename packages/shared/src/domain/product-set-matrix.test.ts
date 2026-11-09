import { describe, expect, it } from 'vitest'
import {
  countProductSetMatrixJobs,
  expandProductSetMatrix,
} from './product-set-matrix.js'

describe('countProductSetMatrixJobs', () => {
  it('counts flat product × effect', () => {
    expect(
      countProductSetMatrixJobs({ productCount: 2, effectCount: 3 }),
    ).toBe(6)
  })

  it('sums independent groups without cross merge', () => {
    expect(
      countProductSetMatrixJobs({
        groups: [
          { productCount: 2, effectCount: 2 },
          { productCount: 1, effectCount: 3 },
        ],
      }),
    ).toBe(7)
  })

  it('ignores incomplete groups', () => {
    expect(
      countProductSetMatrixJobs({
        groups: [
          { productCount: 2, effectCount: 0 },
          { productCount: 0, effectCount: 4 },
          { productCount: 1, effectCount: 1 },
        ],
      }),
    ).toBe(1)
  })
})

describe('expandProductSetMatrix', () => {
  it('expands each group independently', () => {
    const pairs = expandProductSetMatrix([
      { products: ['p1', 'p2'], scenes: ['s1'] },
      { products: ['p1'], scenes: ['s2', 's3'] },
    ])
    expect(pairs.map((p) => `${p.product}:${p.scene}:${p.groupIndex}`)).toEqual(
      ['p1:s1:0', 'p2:s1:0', 'p1:s2:1', 'p1:s3:1'],
    )
  })
})
