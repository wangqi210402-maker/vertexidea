import { describe, expect, it } from 'vitest'
import {
  VERTEX_REPLACE_CODE,
  VERTEX_WHITE_BG_CODE,
  getVertexProduct,
  getVertexProductForJob,
  resolveProductCodeForJob,
} from './vertex-products.js'

describe('vertex-products registry', () => {
  it('resolves 顶点替换 by pipeline and ui entry', () => {
    expect(resolveProductCodeForJob('effectgen', 'effect')).toBe(
      VERTEX_REPLACE_CODE,
    )
    expect(resolveProductCodeForJob('imagegen', 'one-to-one-replace')).toBe(
      VERTEX_REPLACE_CODE,
    )
    expect(getVertexProductForJob('effectgen', 'effect')?.billMode).toBe(
      'product',
    )
    expect(getVertexProduct(VERTEX_REPLACE_CODE)?.displayName).toBe('顶点替换')
  })

  it('does not map ordinary imagegen creative to a product', () => {
    expect(resolveProductCodeForJob('imagegen', 'creative')).toBeUndefined()
  })

  it('resolves 白底图 by pipeline and ui entry', () => {
    expect(resolveProductCodeForJob('effectgen', 'white-bg')).toBe(
      VERTEX_WHITE_BG_CODE,
    )
    expect(resolveProductCodeForJob('imagegen', 'white-bg')).toBe(
      VERTEX_WHITE_BG_CODE,
    )
    expect(getVertexProduct(VERTEX_WHITE_BG_CODE)?.displayName).toBe('白底图')
    expect(getVertexProductForJob('effectgen', 'white-bg')?.locks.ratio).toBe(
      '1:1',
    )
  })
})
