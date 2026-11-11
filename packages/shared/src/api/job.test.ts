import { describe, expect, it } from 'vitest'
import {
  JOB_MAX_OUTPUTS_PHASE_A,
  JobStatus,
  jobStatusLabelZh,
  normalizeJobCreateInput,
  resolveExpectedOutputCount,
  rollupBatchFromUnits,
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

  it('counts white-bg outputs from selected angles', () => {
    expect(
      resolveExpectedOutputCount({
        module: 'effectgen',
        feature: 'white-bg',
        input: { angles: ['sole', 'side45', 'side45'] },
      }),
    ).toBe(2)
    const { input, expectedOutputCount } = normalizeJobCreateInput({
      module: 'effectgen',
      feature: 'white-bg',
      input: {
        imageUrls: ['https://example.com/a.jpg'],
        angles: ['front', 'heel', 'top', 'side45', 'inner', 'sole'],
      },
    })
    expect(expectedOutputCount).toBe(6)
    expect(input.count).toBe(6)
    expect(input.angles).toEqual([
      'front',
      'heel',
      'top',
      'side45',
      'inner',
      'sole',
    ])
  })

  it('counts model-white as two stills per round', () => {
    expect(
      resolveExpectedOutputCount({
        module: 'effectgen',
        feature: 'model-white',
        input: { productImageUrls: ['https://example.com/a.jpg'] },
      }),
    ).toBe(2)
    expect(
      resolveExpectedOutputCount({
        module: 'effectgen',
        feature: 'model-white',
        input: { rounds: 3 },
      }),
    ).toBe(6)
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

describe('rollupBatchFromUnits', () => {
  it('stays queued while all children queued', () => {
    expect(
      rollupBatchFromUnits([
        { status: JobStatus.Queued, progress: 0 },
        { status: JobStatus.Queued, progress: 0 },
      ]),
    ).toEqual({ status: JobStatus.Queued, progress: 0 })
  })

  it('runs when any child is running', () => {
    const r = rollupBatchFromUnits([
      { status: JobStatus.Succeeded, progress: 100 },
      { status: JobStatus.Running, progress: 40 },
    ])
    expect(r.status).toBe(JobStatus.Running)
    expect(r.progress).toBe(70)
  })

  it('marks partial when mixed terminal success/fail', () => {
    expect(
      rollupBatchFromUnits([
        { status: JobStatus.Succeeded, progress: 100 },
        { status: JobStatus.Failed, progress: 10 },
      ]).status,
    ).toBe(JobStatus.Partial)
  })

  it('succeeds only when every unit succeeded', () => {
    expect(
      rollupBatchFromUnits([
        { status: JobStatus.Succeeded, progress: 100 },
        { status: JobStatus.Archived, progress: 100 },
      ]),
    ).toEqual({ status: JobStatus.Succeeded, progress: 100 })
  })
})
