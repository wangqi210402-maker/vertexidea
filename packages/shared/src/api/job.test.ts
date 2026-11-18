import { describe, expect, it } from 'vitest'
import {
  JOB_MAX_OUTPUTS_PHASE_A,
  JobStatus,
  jobSlotPhase,
  jobStatusLabelZh,
  normalizeJobCreateInput,
  resolveExpectedOutputCount,
  rollupBatchFromUnits,
} from './job.js'

describe('resolveExpectedOutputCount / normalizeJobCreateInput', () => {
  it('allows creative imagegen count 1–4 and clamps above', () => {
    expect(
      resolveExpectedOutputCount({
        module: 'imagegen',
        feature: 'creative',
        input: { count: 3 },
      }),
    ).toBe(3)
    expect(
      resolveExpectedOutputCount({
        module: 'imagegen',
        feature: 'creative',
        input: { count: 9 },
      }),
    ).toBe(4)
  })

  it('never invents slots for creative / product-set without count', () => {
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
        input: { prompt: 'x', count: 4 },
      }),
    ).toBe(JOB_MAX_OUTPUTS_PHASE_A)
  })

  it('stamps count + expectedOutputCount into normalized input', () => {
    const { input, expectedOutputCount } = normalizeJobCreateInput({
      module: 'imagegen',
      feature: 'creative',
      input: { prompt: 'shoe', count: 4 },
    })
    expect(expectedOutputCount).toBe(4)
    expect(input.count).toBe(4)
    expect(input.expectedOutputCount).toBe(4)
    expect(input.prompt).toBe('shoe')
  })

  it('counts white-bg outputs from selected angles × rounds', () => {
    expect(
      resolveExpectedOutputCount({
        module: 'effectgen',
        feature: 'white-bg',
        input: { angles: ['sole', 'side45', 'side45'] },
      }),
    ).toBe(2)
    // Invalid rounds fall back to 1 for billing quotes.
    expect(
      resolveExpectedOutputCount({
        module: 'effectgen',
        feature: 'white-bg',
        input: { angles: ['sole', 'side45'], rounds: 3 },
      }),
    ).toBe(2)
    const { input, expectedOutputCount } = normalizeJobCreateInput({
      module: 'effectgen',
      feature: 'white-bg',
      input: {
        imageUrls: ['https://example.com/a.jpg'],
        angles: ['front', 'heel', 'top', 'side45', 'inner', 'sole'],
        rounds: 1,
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

  it('counts model-studio stills from count', () => {
    expect(
      resolveExpectedOutputCount({
        module: 'effectgen',
        feature: 'model-studio',
        input: { count: 3 },
      }),
    ).toBe(3)
    expect(
      resolveExpectedOutputCount({
        module: 'effectgen',
        feature: 'model-studio',
        input: {},
      }),
    ).toBe(2)
  })

  it('counts buyer-show as one still per chosen image', () => {
    expect(
      resolveExpectedOutputCount({
        module: 'effectgen',
        feature: 'buyer-show',
        input: {},
      }),
    ).toBe(4)
    expect(
      resolveExpectedOutputCount({
        module: 'effectgen',
        feature: 'buyer-show',
        input: { count: 1 },
      }),
    ).toBe(1)
    expect(
      resolveExpectedOutputCount({
        module: 'effectgen',
        feature: 'buyer-show',
        input: { count: 6 },
      }),
    ).toBe(6)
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

  it('keeps videogen at 1 and clamps effect stills to 1', () => {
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
        input: { count: 3 },
      }),
    ).toBe(1)
    expect(
      resolveExpectedOutputCount({
        module: 'effectgen',
        feature: 'effect',
        input: { count: 9 },
      }),
    ).toBe(1)
    expect(
      resolveExpectedOutputCount({
        module: 'effectgen',
        feature: 'effect',
        input: {},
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

describe('jobSlotPhase', () => {
  it('shows a stored image without waiting for the sibling task', () => {
    expect(jobSlotPhase({ state: 'completed', hasOutput: true })).toBe('ready')
    expect(jobSlotPhase({ state: 'active', hasOutput: true })).toBe('ready')
  })

  it('follows the queue message when that still has no image yet', () => {
    expect(jobSlotPhase({ state: 'active', hasOutput: false })).toBe('running')
    expect(jobSlotPhase({ state: 'waiting', hasOutput: false })).toBe('pending')
    expect(jobSlotPhase({ state: 'completed', hasOutput: false })).toBe('running')
    expect(jobSlotPhase({ state: 'failed', hasOutput: false })).toBe('failed')
  })
})
