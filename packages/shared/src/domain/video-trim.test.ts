import { describe, expect, it } from 'vitest'
import {
  defaultTrimRange,
  dragTrimEdge,
  referenceVideoTrimBounds,
  resolveTrimRange,
  slideTrimWindow,
  trimmedDurationIssue,
} from './video-trim.js'

describe('referenceVideoTrimBounds', () => {
  it('uses 1–15 for Wan and 2–30 for Seedance 2.5', () => {
    expect(
      referenceVideoTrimBounds({
        modelKey: 'wan3.0-video',
        maxReferenceVideoDurationSec: 15,
      }),
    ).toEqual({ minSec: 1, maxSec: 15 })
    expect(
      referenceVideoTrimBounds({
        modelKey: 'seedance-2.5',
        maxReferenceVideoDurationSec: 30,
      }),
    ).toEqual({ minSec: 2, maxSec: 30 })
  })

  it('keeps Wan and Seedance caps when the catalog row omitted them', () => {
    expect(
      referenceVideoTrimBounds({
        modelKey: 'wan3.0-video',
        maxReferenceVideoDurationSec: null,
      }),
    ).toEqual({ minSec: 1, maxSec: 15 })
    expect(
      referenceVideoTrimBounds({
        modelKey: 'seedance-2.5',
      }),
    ).toEqual({ minSec: 2, maxSec: 30 })
  })

  it('returns null when the model publishes no reference-video cap', () => {
    expect(
      referenceVideoTrimBounds({
        modelKey: 'doubao-seedance-2-5-260628',
        maxReferenceVideoDurationSec: null,
      }),
    ).toBeNull()
  })
})

describe('trim range', () => {
  it('defaults to the head of the clip, capped at the model max', () => {
    expect(
      defaultTrimRange({ durationSec: 16, minSec: 1, maxSec: 15 }),
    ).toEqual({ startSec: 0, endSec: 15 })
    expect(
      defaultTrimRange({ durationSec: 40, minSec: 2, maxSec: 30 }),
    ).toEqual({ startSec: 0, endSec: 30 })
  })

  it('stops a handle at the cap without pushing the other edge', () => {
    const dragged = dragTrimEdge({
      durationSec: 16,
      startSec: 0,
      endSec: 15,
      edge: 'end',
      nextSec: 16,
      minSec: 1,
      maxSec: 15,
    })
    expect(dragged).toEqual({ startSec: 0, endSec: 15 })

    const shrunk = dragTrimEdge({
      durationSec: 16,
      startSec: 0,
      endSec: 15,
      edge: 'start',
      nextSec: 14.5,
      minSec: 1,
      maxSec: 15,
    })
    expect(shrunk.startSec).toBe(14)
    expect(shrunk.endSec).toBe(15)
  })

  it('slides the window and pins it inside the clip', () => {
    const slid = slideTrimWindow({
      durationSec: 16,
      startSec: 0,
      endSec: 15,
      deltaSec: 4,
      minSec: 1,
      maxSec: 15,
    })
    expect(slid.endSec - slid.startSec).toBe(15)
    expect(slid.endSec).toBe(16)
    expect(slid.startSec).toBe(1)
  })

  it('rejects a selection shorter than the model minimum', () => {
    const tooShort = resolveTrimRange({
      durationSec: 40,
      startSec: 0,
      endSec: 1,
      minSec: 2,
      maxSec: 30,
    })
    expect(tooShort.ok).toBe(false)
  })

  it('pulls a too-long selection back to the cap', () => {
    const fitted = resolveTrimRange({
      durationSec: 40,
      startSec: 0,
      endSec: 40,
      minSec: 2,
      maxSec: 30,
    })
    expect(fitted).toEqual({ ok: true, startSec: 0, endSec: 30 })
  })
})

describe('trimmedDurationIssue', () => {
  it('rejects a probe that still rounds past the model cap', () => {
    expect(trimmedDurationIssue(15.6, 1, 15)).toMatch(/超过上限/)
    expect(trimmedDurationIssue(15.4, 1, 15)).toBeNull()
    expect(trimmedDurationIssue(1.4, 2, 30)).toMatch(/短于最短/)
  })
})
