import { describe, expect, it, vi } from 'vitest'
import type { Db } from '../infra/pg.js'
import {
  QUEUE_STALL_LIMIT_REASON,
  failedStatusPatch,
  isTerminalBullFailure,
  queueTerminalFailureMessage,
  settleQueueFailedJob,
} from './settle-queue-failure.js'

const JOB_ID = 'job_bff8a159612eaf906d3ce4bd'

type Row = {
  id: string
  orgId: string
  projectId: string
  userId: string
  costPoints: number
  status: 'queued' | 'running' | 'failed' | 'succeeded'
}

/**
 * Records the drizzle update chain settleQueueFailedJob actually uses.
 * Returns a row only while the in-memory status is still queued/running.
 */
function fakeDb(initial: Row) {
  const state = { ...initial }
  const sets: Record<string, unknown>[] = []
  const db = {
    update() {
      return {
        set(values: Record<string, unknown>) {
          sets.push(values)
          return {
            where() {
              return {
                async returning() {
                  if (state.status !== 'queued' && state.status !== 'running') {
                    return []
                  }
                  state.status = 'failed'
                  return [
                    {
                      id: state.id,
                      orgId: state.orgId,
                      projectId: state.projectId,
                      userId: state.userId,
                      costPoints: state.costPoints,
                    },
                  ]
                },
              }
            },
          }
        },
      }
    },
  }
  return { db: db as unknown as Db, state, sets }
}

describe('queue terminal failure', () => {
  it('maps the bull stall limit to a Chinese message and leaves progress alone', () => {
    expect(queueTerminalFailureMessage(QUEUE_STALL_LIMIT_REASON)).toBe(
      '任务已中断：工作进程失联超过允许次数，请重新发起',
    )
    expect(queueTerminalFailureMessage('  provider exploded  ')).toBe(
      'provider exploded',
    )
    expect(queueTerminalFailureMessage('   ')).toBe('任务失败')

    const patch = failedStatusPatch(QUEUE_STALL_LIMIT_REASON, new Date(0))
    expect(patch.status).toBe('failed')
    expect(patch).not.toHaveProperty('progress')
  })

  it('settles only a finished bull job, or a stall that will not be retried', () => {
    expect(isTerminalBullFailure(undefined, new Error('x'))).toBe(false)
    expect(
      isTerminalBullFailure(
        { id: JOB_ID, finishedOn: undefined },
        new Error('upstream timeout'),
      ),
    ).toBe(false)
    expect(
      isTerminalBullFailure(
        { id: JOB_ID, finishedOn: 1_700_000_000_000 },
        new Error('upstream timeout'),
      ),
    ).toBe(true)
    expect(
      isTerminalBullFailure(
        { id: JOB_ID },
        new Error(QUEUE_STALL_LIMIT_REASON),
      ),
    ).toBe(true)
  })

  it('marks a running job failed and releases the reserved points once', async () => {
    const { db, state, sets } = fakeDb({
      id: JOB_ID,
      orgId: 'org_1',
      projectId: 'prj_1',
      userId: 'usr_1',
      costPoints: 20,
      status: 'running',
    })
    const rollbackJobReserve = vi.fn(async () => {})
    const publish = vi.fn(async () => ({
      type: 'job.failed' as const,
      seq: 1,
      ts: '2026-11-10T00:00:00.000Z',
      payload: { errorMessage: '' },
    }))
    const sse = {
      publish,
      channelForJob: (id: string) => `sse:job:${id}`,
      channelForUser: (id: string) => `sse:user:${id}`,
    }

    const removed: string[] = []
    const redis = {
      async srem(_key: string, member: string) {
        removed.push(member)
        return 1
      },
    }
    const first = await settleQueueFailedJob({
      db,
      wallet: { rollbackJobReserve },
      sse,
      redis,
      jobId: JOB_ID,
      reason: QUEUE_STALL_LIMIT_REASON,
    })
    const second = await settleQueueFailedJob({
      db,
      wallet: { rollbackJobReserve },
      sse,
      redis,
      jobId: JOB_ID,
      reason: QUEUE_STALL_LIMIT_REASON,
    })

    expect(first).toBe('settled')
    expect(second).toBe('skipped')
    expect(state.status).toBe('failed')
    expect(sets[0]).toMatchObject({
      status: 'failed',
      errorMessage: '任务已中断：工作进程失联超过允许次数，请重新发起',
    })
    expect(sets[0]).not.toHaveProperty('progress')
    expect(rollbackJobReserve).toHaveBeenCalledTimes(1)
    expect(removed).toEqual([JOB_ID, JOB_ID])
    expect(rollbackJobReserve).toHaveBeenCalledWith({
      orgId: 'org_1',
      cost: 20,
    })
    expect(publish).toHaveBeenCalledTimes(2)
    expect(publish).toHaveBeenNthCalledWith(
      1,
      `sse:job:${JOB_ID}`,
      expect.objectContaining({
        type: 'job.failed',
        jobId: JOB_ID,
        payload: {
          errorMessage: '任务已中断：工作进程失联超过允许次数，请重新发起',
        },
      }),
    )
  })

  it('sends the DeepSeek translation to the user when one is bound', async () => {
    const { bindFailureLocalizer } = await import(
      '../modules/jobs/error-localize.js'
    )
    const { db, sets } = fakeDb({
      id: JOB_ID,
      orgId: 'org_1',
      projectId: 'prj_1',
      userId: 'usr_1',
      costPoints: 20,
      status: 'running',
    })
    bindFailureLocalizer(async () => '提示词或上传内容违反了平台规则。')
    try {
      const result = await settleQueueFailedJob({
        db,
        wallet: { rollbackJobReserve: async () => {} },
        jobId: JOB_ID,
        reason: 'The warning prompt or uploaded images violated the rules.',
      })
      expect(result).toBe('settled')
      expect(sets[0]).toMatchObject({
        status: 'failed',
        errorMessage: '提示词或上传内容违反了平台规则。',
      })
    } finally {
      bindFailureLocalizer(null)
    }
  })

  it('does not release quota when the row is already terminal', async () => {
    const { db } = fakeDb({
      id: JOB_ID,
      orgId: 'org_1',
      projectId: 'prj_1',
      userId: 'usr_1',
      costPoints: 20,
      status: 'succeeded',
    })
    const rollbackJobReserve = vi.fn(async () => {})
    const result = await settleQueueFailedJob({
      db,
      wallet: { rollbackJobReserve },
      jobId: JOB_ID,
      reason: QUEUE_STALL_LIMIT_REASON,
    })
    expect(result).toBe('skipped')
    expect(rollbackJobReserve).not.toHaveBeenCalled()
  })

  it('does not publish when releasing the reservation throws', async () => {
    const { db } = fakeDb({
      id: JOB_ID,
      orgId: 'org_1',
      projectId: 'prj_1',
      userId: 'usr_1',
      costPoints: 20,
      status: 'queued',
    })
    const publish = vi.fn(async () => ({
      type: 'job.failed' as const,
      seq: 1,
      ts: '2026-11-10T00:00:00.000Z',
      payload: { errorMessage: '' },
    }))
    await expect(
      settleQueueFailedJob({
        db,
        wallet: {
          rollbackJobReserve: async () => {
            throw new Error('redis down')
          },
        },
        sse: {
          publish,
          channelForJob: (id: string) => `sse:job:${id}`,
          channelForUser: (id: string) => `sse:user:${id}`,
        },
        jobId: JOB_ID,
        reason: 'worker exited',
      }),
    ).rejects.toThrow('redis down')
    expect(publish).not.toHaveBeenCalled()
  })
})
