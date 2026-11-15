import { describe, expect, it } from 'vitest'
import {
  countProductSetMatrixJobs,
  expandProductSetMatrix,
  expandReplaceEffectJobs,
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

describe('expandReplaceEffectJobs', () => {
  it('builds one unit per effect URL with shared product refs', () => {
    const jobs = expandReplaceEffectJobs({
      effectUrls: ['https://e/1.jpg', 'https://e/2.jpg'],
      effectObjectKeys: ['org_x/e1.jpg', 'org_x/e2.jpg'],
      productImageUrls: ['https://p/a.jpg'],
      productImageObjectKeys: ['org_x/p.jpg'],
      swapMode: 'shoes',
      resolution: '2K',
      ratio: 'auto',
    })
    expect(jobs).toHaveLength(2)
    expect(jobs[0]?.effectImageUrls).toEqual(['https://e/1.jpg'])
    expect(jobs[0]?.effectImageObjectKeys).toEqual(['org_x/e1.jpg'])
    expect(jobs[1]?.effectImageUrls).toEqual(['https://e/2.jpg'])
    expect(jobs[1]?.effectImageObjectKeys).toEqual(['org_x/e2.jpg'])
    expect(jobs[0]?.productImageUrls).toEqual(['https://p/a.jpg'])
    expect(jobs[0]?.productImageObjectKeys).toEqual(['org_x/p.jpg'])
    expect(jobs[1]?.productImageUrls).toEqual(['https://p/a.jpg'])
    expect(
      countProductSetMatrixJobs({
        productCount: 1,
        effectCount: jobs.length,
      }),
    ).toBe(2)
  })

  it('returns empty when no effect urls', () => {
    expect(
      expandReplaceEffectJobs({
        effectUrls: [],
        productImageUrls: ['https://p/a.jpg'],
      }),
    ).toEqual([])
  })
})
