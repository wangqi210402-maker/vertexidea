import { describe, expect, it } from 'vitest'
import type { Job } from '../../api/job.js'
import { VertexErrorCode } from '../../api/errors.js'
import type { Notification } from '../../domain/notifications.js'
import { createEntityIndex } from './entity-index.js'
import { searchRank } from './search.js'
import { cursorPage, paginate } from './paginate.js'
import { aggregateJobProgress } from './jobs.js'
import { buildWorkbenchSummary, countBy } from './summary.js'
import { markNotificationsRead } from './notifications.js'
import { quotaPrecheck } from './quota.js'

describe('createEntityIndex + searchRank', () => {
  const entities = [
    {
      id: 'a',
      text: ['Red running shoe'],
      tags: ['sport'],
      boost: 2,
      updatedAt: '2026-01-02T00:00:00.000Z',
    },
    {
      id: 'b',
      text: ['Blue casual sneaker'],
      tags: ['lifestyle'],
      boost: 0,
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'c',
      text: ['Red formal shoe'],
      tags: ['formal'],
      boost: 1,
      updatedAt: '2026-01-03T00:00:00.000Z',
    },
  ]

  it('indexes tokens and ranks by overlap + boost', () => {
    const index = createEntityIndex(entities)
    const hits = searchRank(index, 'red shoe')
    expect(hits.map((h) => h.entity.id)).toEqual(['a', 'c'])
    expect(hits[0]!.score).toBeGreaterThan(hits[1]!.score)
  })

  it('returns all when query empty', () => {
    const index = createEntityIndex(entities)
    const hits = searchRank(index, '')
    expect(hits).toHaveLength(3)
  })
})

describe('paginate / cursorPage', () => {
  const items = Array.from({ length: 25 }, (_, i) => ({ id: `id-${i}` }))

  it('offset paginates with nextCursor page hint', () => {
    const page = paginate(items, { page: 2, pageSize: 10 })
    expect(page.items).toHaveLength(10)
    expect(page.items[0]?.id).toBe('id-10')
    expect(page.total).toBe(25)
    expect(page.nextCursor).toBe('3')
  })

  it('cursor paginates exclusive of cursor', () => {
    const first = cursorPage(items, { pageSize: 5 })
    expect(first.items.map((x) => x.id)).toEqual([
      'id-0',
      'id-1',
      'id-2',
      'id-3',
      'id-4',
    ])
    expect(first.nextCursor).toBe('id-4')
    const second = cursorPage(items, { pageSize: 5, cursor: first.nextCursor })
    expect(second.items[0]?.id).toBe('id-5')
  })
})

describe('aggregateJobProgress', () => {
  const base = {
    module: 'imagegen' as const,
    feature: 'creative',
    costPoints: 10,
    expectedOutputCount: 1,
    role: 'unit' as const,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    input: {},
    outputs: [],
  }

  it('averages progress and counts active / abnormal', () => {
    const jobs: Job[] = [
      { ...base, id: '1', status: 'running', progress: 40 },
      { ...base, id: '2', status: 'succeeded', progress: 100 },
      { ...base, id: '3', status: 'queued', progress: 0 },
      { ...base, id: '4', status: 'failed', progress: 10 },
    ]
    const agg = aggregateJobProgress(jobs)
    expect(agg.count).toBe(4)
    expect(agg.activeCount).toBe(2)
    expect(agg.abnormalCount).toBe(1)
    expect(agg.byStatus.succeeded).toBe(1)
    expect(agg.averageProgress).toBeCloseTo((40 + 100 + 0 + 10) / 4)
  })
})

describe('buildWorkbenchSummary + markNotificationsRead', () => {
  it('builds summary with unread and active jobs', () => {
    const notifications: Notification[] = [
      {
        id: 'n1',
        kind: 'system',
        title: 'Welcome',
        body: 'hi',
        read: false,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'n2',
        kind: 'job',
        title: 'Done',
        body: 'ok',
        read: true,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ]
    const summary = buildWorkbenchSummary({
      displayName: 'Ada',
      capabilities: [],
      stats: [{ id: 'jobs', label: 'Jobs', value: 1 }],
      notifications,
      jobs: [
        {
          id: 'j1',
          module: 'imagegen',
          feature: 'creative',
          status: 'running',
          progress: 20,
          costPoints: 5,
          expectedOutputCount: 1,
          role: 'unit',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          input: {},
          outputs: [],
        },
      ],
      recentGenerations: [],
      guides: [],
    })
    expect(summary.unreadNotificationCount).toBe(1)
    expect(summary.activeJobs).toHaveLength(1)
    expect(summary.greeting).toContain('Ada')
  })

  it('marks selected notifications read', () => {
    const notifications: Notification[] = [
      {
        id: 'n1',
        kind: 'system',
        title: 'a',
        body: 'a',
        read: false,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'n2',
        kind: 'system',
        title: 'b',
        body: 'b',
        read: false,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ]
    const { result, notifications: next } = markNotificationsRead(notifications, {
      ids: ['n1'],
    })
    expect(result.updatedIds).toEqual(['n1'])
    expect(result.unreadCount).toBe(1)
    expect(next.find((n) => n.id === 'n1')?.read).toBe(true)
  })

  it('marks all unread when all=true', () => {
    const notifications: Notification[] = [
      {
        id: 'n1',
        kind: 'system',
        title: 'a',
        body: 'a',
        read: false,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ]
    const { result } = markNotificationsRead(notifications, { all: true })
    expect(result.unreadCount).toBe(0)
  })
})

describe('quotaPrecheck', () => {
  it('rejects insufficient points', () => {
    const res = quotaPrecheck(
      { pointsBalance: 5 },
      { costPoints: 10 },
    )
    expect(res.ok).toBe(false)
    if (!res.ok) {
      expect(res.code).toBe(VertexErrorCode.QUOTA)
    }
  })

  it('rejects active job cap', () => {
    const res = quotaPrecheck(
      { pointsBalance: 100, maxActiveJobs: 2, activeJobCount: 2 },
      { costPoints: 1, checkActiveJobs: true },
    )
    expect(res.ok).toBe(false)
  })

  it('passes when within quota', () => {
    const res = quotaPrecheck(
      { pointsBalance: 100, maxActiveJobs: 3, activeJobCount: 1 },
      { costPoints: 10, checkActiveJobs: true },
    )
    expect(res).toEqual({ ok: true })
  })
})

describe('countBy', () => {
  it('counts keys', () => {
    expect(countBy([{ t: 'a' }, { t: 'a' }, { t: 'b' }], (x) => x.t)).toEqual({
      a: 2,
      b: 1,
    })
  })
})
