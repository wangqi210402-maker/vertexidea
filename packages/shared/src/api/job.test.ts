import { describe, expect, it } from 'vitest'
import {
  JOB_MAX_OUTPUTS_PHASE_A,
  jobStatusLabelZh,
  normalizeJobCreateInput,
  resolveExpectedOutputCount,
} from './job.js'

describe('resolveExpectedOutputCount / normalizeJobCreateInput', () => {
  it('clamps imagegen count>1 to Phase A max (1)', () => {
    expect(
      resolveExpectedOutputCount({
        module: 'imagegen',
        feature: 'creative',
        input: { count: 4 },
      }),
    ).toBe(JOB_MAX_OUTPUTS_PHASE_A)
  })

  it('never invents 4 slots for creative / product-set without count', () => {
    expect(
      resolveExpectedOutputCount({
        module: 'imagegen',
        feature: 'creative',
        input: {},
      }),
    ).toBe(1)
    expect(
      resolveExpectedOutputCount({
        module: 'imagegen',
        feature: 'product-set',
        input: { prompt: 'x' },
      }),
    ).toBe(1)
  })

  it('stamps count + expectedOutputCount into normalized input', () => {
    const { input, expectedOutputCount } = normalizeJobCreateInput({
      module: 'imagegen',
      feature: 'creative',
      input: { prompt: 'shoe', count: 4 },
    })
    expect(expectedOutputCount).toBe(1)
    expect(input.count).toBe(1)
    expect(input.expectedOutputCount).toBe(1)
    expect(input.prompt).toBe('shoe')
  })

  it('keeps videogen / effectgen at 1', () => {
    expect(
      resolveExpectedOutputCount({
        module: 'videogen',
        input: { count: 9 },
      }),
    ).toBe(1)
    expect(
      resolveExpectedOutputCount({
        module: 'effectgen',
        feature: 'effect',
        input: { n: 3 },
      }),
    ).toBe(1)
  })
})

describe('jobStatusLabelZh', () => {
  it('labels failed as 失败, not 执行中断', () => {
    expect(jobStatusLabelZh('failed')).toBe('失败')
    expect(jobStatusLabelZh('cancelled')).toBe('已取消')
    expect(jobStatusLabelZh('running')).toBe('执行中')
  })
})
