import { describe, expect, it } from 'vitest'
import { ApiPath } from './paths.js'

describe('adminProductPrice', () => {
  it('keeps the Fastify placeholder literal', () => {
    expect(ApiPath.adminProductPrice(':code')).toBe(
      '/api/v0/admin/product-prices/:code',
    )
  })

  it('keeps dotted product codes as one path segment', () => {
    expect(ApiPath.adminProductPrice('vertex.white-bg')).toBe(
      '/api/v0/admin/product-prices/vertex.white-bg',
    )
    expect(ApiPath.adminProductPrice('vertex.replace')).toBe(
      '/api/v0/admin/product-prices/vertex.replace',
    )
  })
})
