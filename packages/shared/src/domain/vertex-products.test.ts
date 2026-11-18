import { describe, expect, it } from 'vitest'
import {
  VERTEX_BUYER_SHOW_CODE,
  VERTEX_MODEL_STUDIO_CODE,
  VERTEX_MODEL_WHITE_CODE,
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

  it('resolves 白底模特 by pipeline and the bg-replace entry', () => {
    expect(resolveProductCodeForJob('effectgen', 'model-white')).toBe(
      VERTEX_MODEL_WHITE_CODE,
    )
    expect(resolveProductCodeForJob('imagegen', 'bg-replace')).toBe(
      VERTEX_MODEL_WHITE_CODE,
    )
    expect(getVertexProduct(VERTEX_MODEL_WHITE_CODE)?.displayName).toBe(
      '白底模特',
    )
    expect(getVertexProductForJob('effectgen', 'model-white')?.locks).toMatchObject(
      { ratio: '2:3', count: 2 },
    )
  })

  it('resolves 买家秀 by pipeline and the imagegen entry', () => {
    expect(resolveProductCodeForJob('effectgen', 'buyer-show')).toBe(
      VERTEX_BUYER_SHOW_CODE,
    )
    expect(resolveProductCodeForJob('imagegen', 'buyer-show')).toBe(
      VERTEX_BUYER_SHOW_CODE,
    )
    expect(getVertexProduct(VERTEX_BUYER_SHOW_CODE)?.displayName).toBe('买家秀')
    expect(getVertexProductForJob('effectgen', 'buyer-show')?.locks).toMatchObject(
      { ratio: 'auto', ratioLocked: false, count: 4 },
    )
  })

  it('resolves 虚拟模特 by pipeline and library entry', () => {
    expect(resolveProductCodeForJob('effectgen', 'model-studio')).toBe(
      VERTEX_MODEL_STUDIO_CODE,
    )
    expect(resolveProductCodeForJob('library', 'model-studio')).toBe(
      VERTEX_MODEL_STUDIO_CODE,
    )
    expect(getVertexProduct(VERTEX_MODEL_STUDIO_CODE)?.displayName).toBe(
      '虚拟模特',
    )
    expect(
      getVertexProductForJob('effectgen', 'model-studio')?.locks,
    ).toMatchObject({ ratio: '2:3', count: 2 })
  })
})
