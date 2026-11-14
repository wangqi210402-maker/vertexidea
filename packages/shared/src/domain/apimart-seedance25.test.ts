import { describe, expect, it } from 'vitest'
import {
  assertSeedance25ReferenceVideoDuration,
  isApimartSeedance25ModelKey,
  toApimartSeedanceEditPrompt,
} from './apimart-seedance25.js'

describe('isApimartSeedance25ModelKey', () => {
  it('matches seedance-2.5', () => {
    expect(isApimartSeedance25ModelKey('seedance-2.5')).toBe(true)
    expect(isApimartSeedance25ModelKey('wan3.0-video')).toBe(false)
  })
})

describe('assertSeedance25ReferenceVideoDuration', () => {
  it('accepts 2–30s', () => {
    expect(() =>
      assertSeedance25ReferenceVideoDuration({ referenceVideoSec: 12 }),
    ).not.toThrow()
  })

  it('rejects under 2s or over 30s', () => {
    expect(() =>
      assertSeedance25ReferenceVideoDuration({ referenceVideoSec: 1 }),
    ).toThrow(/不能短于/)
    expect(() =>
      assertSeedance25ReferenceVideoDuration({ referenceVideoSec: 31 }),
    ).toThrow(/不能超过/)
  })
})

describe('toApimartSeedanceEditPrompt', () => {
  it('prepends edit lead when missing', () => {
    const out = toApimartSeedanceEditPrompt({
      mode: 'shoe',
      prompt: '生成一条12秒、9:16的写实女鞋短视频。人物走路。',
    })
    expect(out).toMatch(/^编辑视频：/)
    expect(out).toContain('@视频1')
    expect(out).not.toMatch(/^生成一条/)
  })

  it('keeps @图片 tokens', () => {
    const out = toApimartSeedanceEditPrompt({
      mode: 'shoe_face',
      prompt: '编辑视频：用@图片2换脸，鞋跟@图片1，@视频1运镜。',
    })
    expect(out).toContain('@图片1')
    expect(out).toContain('@视频1')
  })
})
