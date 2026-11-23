import { describe, expect, it } from 'vitest'
import { timelineSendDetail } from './upstream-claim.js'

describe('timelineSendDetail', () => {
  it('keeps the prompt and hides a key or an inline image', () => {
    const detail = timelineSendDetail('/v1/images/generations', {
      model: 'gpt-image-2.6-ext',
      prompt: 'a young fashion model, full body',
      apiKey: 'sk-secret',
      image: `data:image/jpeg;base64,${'a'.repeat(3000)}`,
    })
    expect(detail.path).toBe('/v1/images/generations')
    expect(detail.body).toEqual({
      model: 'gpt-image-2.6-ext',
      prompt: 'a young fashion model, full body',
      apiKey: '[已隐藏]',
      image: expect.stringContaining('省略'),
    })
  })
})