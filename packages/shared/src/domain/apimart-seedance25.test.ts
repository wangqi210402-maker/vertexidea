import { describe, expect, it } from 'vitest'
import {
  assertSeedance25ReferenceVideoDuration,
  isApimartSeedance25ModelKey,
  scrubSeedanceReferencePrompt,
  toApimartSeedanceReferencePrompt,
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

describe('toApimartSeedanceReferencePrompt', () => {
  it('leads with reference wording and keeps the generation opening', () => {
    const out = toApimartSeedanceReferencePrompt({
      mode: 'shoe',
      prompt: '生成一条12秒、9:16的写实女鞋短视频。将鞋子替换为新款。',
    })
    expect(out).toMatch(/^参考@视频1/)
    expect(out).toContain('生成一条12秒')
    expect(out).toContain('@图片')
    expect(out).not.toMatch(/编辑|替换|删除|修改|增加|去掉|换成|延长|续写/)
  })

  it('keeps @图片 tokens after scrubbing edit wording', () => {
    const out = toApimartSeedanceReferencePrompt({
      mode: 'shoe_face',
      prompt: '编辑视频：用@图片2换脸，鞋跟@图片1，@视频1运镜。',
    })
    expect(out).toContain('@图片1')
    expect(out).toContain('@图片2')
    expect(out).toContain('@视频1')
    expect(scrubSeedanceReferencePrompt(out)).toBe(out)
  })
})
