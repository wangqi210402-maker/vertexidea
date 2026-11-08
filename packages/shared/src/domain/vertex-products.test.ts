import { describe, expect, it } from 'vitest'
import {
  VERTEX_REPLACE_CODE,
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
})
