import { describe, expect, it } from 'vitest'
import {
  assertWan30ReferenceDurationBudget,
  isApimartWan30ModelKey,
  toApimartWanReferencePrompt,
} from './apimart-wan30.js'

describe('isApimartWan30ModelKey', () => {
  it('matches standard and prime keys', () => {
    expect(isApimartWan30ModelKey('wan3.0-video')).toBe(true)
    expect(isApimartWan30ModelKey('wan3.0-video-prime')).toBe(true)
    expect(isApimartWan30ModelKey('WAN3.0-VIDEO')).toBe(true)
    expect(isApimartWan30ModelKey('seedance-2.5')).toBe(false)
  })
})

describe('toApimartWanReferencePrompt', () => {
  it('rewrites @图片 / @视频 to 图 / 视频', () => {
    expect(
      toApimartWanReferencePrompt('用@图片1换@视频1里的鞋，保留@图片2细节'),
    ).toBe('用图1换视频1里的鞋，保留图2细节')
  })
})

describe('assertWan30ReferenceDurationBudget', () => {
  it('accepts ref+out within 30 and ref ≤15', () => {
    expect(() =>
      assertWan30ReferenceDurationBudget({
        referenceVideoSec: 12,
        outputDurationSec: 12,
      }),
    ).not.toThrow()
  })

  it('rejects ref longer than 15s', () => {
    expect(() =>
      assertWan30ReferenceDurationBudget({
        referenceVideoSec: 16,
        outputDurationSec: 5,
      }),
    ).toThrow(/不能超过 15/)
  })

  it('rejects ref+out over 30', () => {
    expect(() =>
      assertWan30ReferenceDurationBudget({
        referenceVideoSec: 15,
        outputDurationSec: 16,
      }),
    ).toThrow(/超过 Wan3\.0 上限 30/)
  })
})
