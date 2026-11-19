import Fastify from 'fastify'
import { describe, expect, it } from 'vitest'
import { ApiPath } from '@vertexidea/shared'

describe('PUT admin product price', () => {
  it('matches product codes that contain a dot', async () => {
    const app = Fastify()
    app.put(ApiPath.adminProductPrice(':code'), async (req) => {
      const { code } = req.params as { code: string }
      return { code }
    })
    const res = await app.inject({
      method: 'PUT',
      url: ApiPath.adminProductPrice('vertex.white-bg'),
    })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({ code: 'vertex.white-bg' })
    await app.close()
  })
})
