import { describe, expect, it } from 'vitest'
import {
  buildDeepSeekRecognitionBody,
  DEEPSEEK_RECOGNITION_MAX_TOKENS,
} from './recognize.js'

describe('buildDeepSeekRecognitionBody', () => {
  const input = {
    prompt: '写一段换鞋正文',
    imageUrls: ['https://example.com/a.jpg', 'https://example.com/b.jpg'],
  }

  it('defaults to fast recognition: high detail, no thinking, capped tokens', () => {
    const body = buildDeepSeekRecognitionBody(input)
    expect(body.thinking).toEqual({ type: 'disabled' })
    expect(body.reasoning_effort).toBeUndefined()
    expect(body.max_tokens).toBe(DEEPSEEK_RECOGNITION_MAX_TOKENS)
    const parts = body.messages[0]!.content
    expect(parts).toHaveLength(3)
    expect(parts[1]).toMatchObject({
      type: 'image_url',
      image_url: { detail: 'high' },
    })
  })

  it('allows opting into thinking for debug', () => {
    const body = buildDeepSeekRecognitionBody(input, {
      thinking: true,
      detail: 'original',
      maxTokens: 2048,
    })
    expect(body.thinking).toEqual({ type: 'enabled' })
    expect(body.reasoning_effort).toBe('max')
    expect(body.max_tokens).toBe(2048)
    expect(body.messages[0]!.content[1]).toMatchObject({
      image_url: { detail: 'original' },
    })
  })
})
