import { describe, expect, it } from 'vitest'
import {
  JobTimelinePhase,
  JobTimelineStep,
  jobTimelineStepLabelZh,
  timelineStepFromPipelineMessage,
} from '@vertexidea/shared'
import type { Db } from '../../../infra/pg.js'
import { recordTimeline, synthesizeTimeline } from './timeline.js'

function fakeTimelineDb(existingMax: number | null = null) {
  const inserted: Array<Record<string, unknown>> = []
  let maxSeq = existingMax
  const db = {
    select() {
      return {
        from() {
          return {
            where: async () => [{ m: maxSeq }],
          }
        },
      }
    },
    insert() {
      return {
        values(row: Record<string, unknown>) {
          inserted.push(row)
          maxSeq = Number(row.seq)
          return {
            returning: async () => [
              {
                ...row,
                at: row.at instanceof Date ? row.at : new Date(),
                channelId: row.channelId ?? null,
                modelKey: row.modelKey ?? null,
                message: row.message ?? null,
                detail: row.detail ?? null,
              },
            ],
          }
        },
      }
    },
  }
  return { db: db as unknown as Db, inserted }
}

describe('recordTimeline', () => {
  it('increments seq from max(seq)+1', async () => {
    const { db, inserted } = fakeTimelineDb(2)
    const first = await recordTimeline(db, {
      jobId: 'job_a',
      step: JobTimelineStep.WorkerClaimed,
      phase: JobTimelinePhase.Started,
      message: 'Worker 领取任务',
    })
    const second = await recordTimeline(db, {
      jobId: 'job_a',
      step: JobTimelineStep.PersistTos,
      phase: JobTimelinePhase.Succeeded,
    })
    expect(first?.seq).toBe(3)
    expect(second?.seq).toBe(4)
    expect(inserted.map((r) => r.seq)).toEqual([3, 4])
  })

  it('starts at seq 1 when the job has no events', async () => {
    const { db } = fakeTimelineDb(null)
    const event = await recordTimeline(db, {
      jobId: 'job_b',
      step: JobTimelineStep.Queued,
      phase: JobTimelinePhase.Succeeded,
    })
    expect(event?.seq).toBe(1)
  })
})

describe('jobTimelineStepLabelZh', () => {
  it('maps known steps to Chinese labels', () => {
    expect(jobTimelineStepLabelZh(JobTimelineStep.Queued)).toBe('任务进入队列')
    expect(jobTimelineStepLabelZh(JobTimelineStep.WorkerClaimed)).toBe(
      'Worker 领取任务',
    )
    expect(jobTimelineStepLabelZh(JobTimelineStep.PersistTos)).toBe(
      '写入对象存储',
    )
    expect(jobTimelineStepLabelZh(JobTimelineStep.Failed)).toBe('失败')
  })

  it('falls back to the raw step for unknowns', () => {
    expect(jobTimelineStepLabelZh('custom_step')).toBe('custom_step')
  })
})

describe('timelineStepFromPipelineMessage', () => {
  it('maps pipeline stage messages', () => {
    expect(timelineStepFromPipelineMessage('recognition')).toBe(
      JobTimelineStep.Recognition,
    )
    expect(timelineStepFromPipelineMessage('reverse')).toBe(
      JobTimelineStep.Reverse,
    )
    expect(timelineStepFromPipelineMessage('反推中')).toBe(
      JobTimelineStep.Reverse,
    )
    expect(timelineStepFromPipelineMessage('反推重试 2/3')).toBe(
      JobTimelineStep.Reverse,
    )
    expect(timelineStepFromPipelineMessage('读取参考视频')).toBe(
      JobTimelineStep.Reverse,
    )
    expect(timelineStepFromPipelineMessage('submitting')).toBe(
      JobTimelineStep.UpstreamSubmit,
    )
    expect(timelineStepFromPipelineMessage('polling')).toBe(
      JobTimelineStep.UpstreamPoll,
    )
    expect(timelineStepFromPipelineMessage('angle:front')).toBe(
      JobTimelineStep.AngleRender,
    )
  })

  it('returns null for empty messages', () => {
    expect(timelineStepFromPipelineMessage(null)).toBeNull()
    expect(timelineStepFromPipelineMessage('')).toBeNull()
  })
})

describe('synthesizeTimeline', () => {
  const base = {
    id: 'job_1',
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:05:00.000Z'),
  }

  it('returns queued only while still queued', () => {
    const events = synthesizeTimeline({ ...base, status: 'queued' })
    expect(events).toHaveLength(1)
    expect(events[0]?.step).toBe(JobTimelineStep.Queued)
    expect(events[0]?.synthetic).toBe(true)
  })

  it('adds worker_claimed while running without durable events', () => {
    const events = synthesizeTimeline({ ...base, status: 'running' })
    expect(events.map((e) => e.step)).toEqual([
      JobTimelineStep.Queued,
      JobTimelineStep.WorkerClaimed,
    ])
    expect(events[1]?.phase).toBe(JobTimelinePhase.Started)
  })

  it('ends with failed for failed jobs and carries errorMessage', () => {
    const events = synthesizeTimeline({
      ...base,
      status: 'failed',
      errorMessage: '上游超时',
    })
    expect(events).toHaveLength(2)
    expect(events[1]?.step).toBe(JobTimelineStep.Failed)
    expect(events[1]?.phase).toBe(JobTimelinePhase.Failed)
    expect(events[1]?.message).toBe('上游超时')
    expect(events.every((e) => e.synthetic)).toBe(true)
  })

  it('ends with finished for succeeded jobs', () => {
    const events = synthesizeTimeline({ ...base, status: 'succeeded' })
    expect(events.map((e) => e.step)).toEqual([
      JobTimelineStep.Queued,
      JobTimelineStep.Finished,
    ])
  })
})
