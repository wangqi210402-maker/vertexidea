import { describe, expect, it } from 'vitest'
import {
  jobHasUpstreamSubmission,
  timelineStepMeansUpstreamSubmitted,
  uncommittedReserve,
} from './job-cancel.js'

describe('timelineStepMeansUpstreamSubmitted', () => {
  it('ignores queue and local steps', () => {
    for (const step of [
      'queued',
      'worker_claimed',
      'binding',
      'resolve_model',
      '撰写提示词',
      '绑定素材',
      '已入队 4 张',
    ]) {
      expect(timelineStepMeansUpstreamSubmitted(step)).toBe(false)
    }
  })

  it('treats upstream calls as submitted', () => {
    for (const step of [
      'upstream_submit',
      'generate',
      'recognition',
      '生成中',
      '识别中',
      '超分中',
    ]) {
      expect(timelineStepMeansUpstreamSubmitted(step)).toBe(true)
    }
  })
})

describe('jobHasUpstreamSubmission', () => {
  it('is false before any upstream step', () => {
    expect(
      jobHasUpstreamSubmission({
        providerRefs: [null],
        steps: ['queued', 'worker_claimed'],
      }),
    ).toBe(false)
  })

  it('is true once a provider ref or upstream step exists', () => {
    expect(
      jobHasUpstreamSubmission({
        providerRefs: ['apimart:task'],
        steps: [],
      }),
    ).toBe(true)
    expect(
      jobHasUpstreamSubmission({
        steps: ['queued', '识别中'],
      }),
    ).toBe(true)
  })
})

describe('uncommittedReserve', () => {
  it('returns the whole cost for a single job', () => {
    expect(
      uncommittedReserve({ role: 'unit', costPoints: 80, units: [] }),
    ).toBe(80)
  })

  it('subtracts units that already committed or released their share', () => {
    expect(
      uncommittedReserve({
        role: 'batch',
        costPoints: 100,
        units: [
          { status: 'succeeded', costPoints: 40 },
          { status: 'failed', costPoints: 20 },
          { status: 'queued', costPoints: 40 },
        ],
      }),
    ).toBe(40)
  })
})
