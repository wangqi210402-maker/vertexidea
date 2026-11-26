import { describe, expect, it } from 'vitest'
import { DEEPSEEK_MAX_REASONING_EFFORT } from './recognize.js'

describe('DeepSeek recognition effort', () => {
  it('uses high reasoning effort instead of max', () => {
    expect(DEEPSEEK_MAX_REASONING_EFFORT).toBe('high')
  })
})
