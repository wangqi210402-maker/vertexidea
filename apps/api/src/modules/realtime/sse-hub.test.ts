import { describe, it, expect, beforeEach } from 'vitest'
import { RealtimeEventType } from '@vertexidea/shared'
import { SseHub, SSE_BUFFER_MAXLEN } from './sse-hub.js'

type StreamEntry = [string, string[]]

/**
 * Minimal Redis stand-in for SseHub: INCR, XADD/XRANGE, PUBLISH/SUBSCRIBE.
 */
class MemoryRedis {
  private strings = new Map<string, string>()
  private streams = new Map<string, StreamEntry[]>()
  private handlers = new Map<string, Set<(ch: string, msg: string) => void>>()
  private idSeq = 0
  public messageHandler: ((channel: string, message: string) => void) | null =
    null

  on(event: string, handler: (channel: string, message: string) => void): this {
    if (event === 'message') this.messageHandler = handler
    return this
  }

  async incr(key: string): Promise<number> {
    const n = Number(this.strings.get(key) ?? 0) + 1
    this.strings.set(key, String(n))
    return n
  }

  async xadd(
    key: string,
    maxlenFlag: string,
    approx: string,
    maxlen: string,
    id: string,
    field: string,
    value: string,
  ): Promise<string> {
    expect(maxlenFlag).toBe('MAXLEN')
    expect(approx).toBe('~')
    expect(id).toBe('*')
    expect(field).toBe('event')
    const limit = Number(maxlen)
    let entries = this.streams.get(key)
    if (!entries) {
      entries = []
      this.streams.set(key, entries)
    }
    this.idSeq += 1
    const entryId = `1-${this.idSeq}`
    entries.push([entryId, [field, value]])
    while (entries.length > limit) entries.shift()
    return entryId
  }

  async xrange(
    key: string,
    _start: string,
    _end: string,
  ): Promise<StreamEntry[]> {
    return [...(this.streams.get(key) ?? [])]
  }

  async publish(channel: string, message: string): Promise<number> {
    const set = this.handlers.get(channel)
    if (!set) return 0
    for (const h of set) h(channel, message)
    this.messageHandler?.(channel, message)
    return set.size
  }

  async subscribe(...channels: string[]): Promise<number> {
    for (const ch of channels) {
      if (!this.handlers.has(ch)) this.handlers.set(ch, new Set())
    }
    return channels.length
  }

  async unsubscribe(...channels: string[]): Promise<number> {
    for (const ch of channels) this.handlers.delete(ch)
    return channels.length
  }

  async quit(): Promise<'OK'> {
    return 'OK'
  }
}

function mockReply() {
  const chunks: string[] = []
  let ended = false
  const raw = {
    writeHead: () => undefined,
    write: (chunk: string) => {
      chunks.push(chunk)
      return true
    },
    on: () => undefined,
    off: () => undefined,
    writableEnded: false,
    end: () => {
      ended = true
      raw.writableEnded = true
    },
    destroy: () => {
      ended = true
    },
  }
  return {
    reply: {
      raw,
      hijack: () => undefined,
    } as unknown as import('fastify').FastifyReply,
    chunks,
    text: () => chunks.join(''),
    ended: () => ended,
  }
}

describe('SseHub Redis stream catch-up', () => {
  let redis: MemoryRedis
  let hub: SseHub

  beforeEach(() => {
    redis = new MemoryRedis()
    hub = new SseHub(redis as unknown as import('ioredis').Redis, () => {
      const sub = new MemoryRedis()
      // Wire subscriber so fanout sees publishes on the shared bus.
      const originalPublish = redis.publish.bind(redis)
      redis.publish = async (channel: string, message: string) => {
        const n = await originalPublish(channel, message)
        sub.messageHandler?.(channel, message)
        return n
      }
      return sub as unknown as import('ioredis').Redis
    })
  })

  it('persists published events to a bounded stream', async () => {
    const channel = hub.channelForJob('job_test')
    const a = await hub.publish(channel, {
      type: RealtimeEventType.JobProgress,
      jobId: 'job_test',
      payload: { progress: 10 },
    })
    const b = await hub.publish(channel, {
      type: RealtimeEventType.JobProgress,
      jobId: 'job_test',
      payload: { progress: 50 },
    })
    expect(a.seq).toBe(1)
    expect(b.seq).toBe(2)

    const { events, gap } = await hub.readCatchup(channel, 0)
    expect(gap).toBe(false)
    expect(events.map((e) => e.seq)).toEqual([1, 2])
    expect(events[1]?.payload).toEqual({ progress: 50 })
  })

  it('replays only events after Last-Event-ID in order', async () => {
    const channel = hub.channelForUser('user_1')
    for (let p = 1; p <= 5; p++) {
      await hub.publish(channel, {
        type: RealtimeEventType.JobProgress,
        jobId: 'job_x',
        payload: { progress: p * 20 },
      })
    }

    const { events, gap } = await hub.readCatchup(channel, 2)
    expect(gap).toBe(false)
    expect(events.map((e) => e.seq)).toEqual([3, 4, 5])
    expect(events.every((e) => e.type === RealtimeEventType.JobProgress)).toBe(
      true,
    )
  })

  it('reports gap when buffer was trimmed past Last-Event-ID', async () => {
    const small = new SseHub(
      redis as unknown as import('ioredis').Redis,
      () => redis as unknown as import('ioredis').Redis,
      3,
    )
    const channel = small.channelForJob('job_gap')
    for (let i = 0; i < 6; i++) {
      await small.publish(channel, {
        type: RealtimeEventType.JobProgress,
        jobId: 'job_gap',
        payload: { progress: i },
      })
    }
    // Buffer maxlen 3 → oldest remaining seq is 4; asking after 1 ⇒ gap
    const { events, gap } = await small.readCatchup(channel, 1)
    expect(gap).toBe(true)
    expect(events[0]?.seq).toBeGreaterThan(2)
    expect(events.map((e) => e.seq)).toEqual([4, 5, 6])
  })

  it('subscribe with lastEventId writes catch-up frames then continues', async () => {
    const channel = hub.channelForJob('job_sub')
    await hub.publish(channel, {
      type: RealtimeEventType.JobProgress,
      jobId: 'job_sub',
      payload: { progress: 25 },
    })
    await hub.publish(channel, {
      type: RealtimeEventType.JobProgress,
      jobId: 'job_sub',
      payload: { progress: 75 },
    })
    await hub.publish(channel, {
      type: RealtimeEventType.JobSucceeded,
      jobId: 'job_sub',
      payload: { outputIds: ['out_1'] },
    })

    const { reply, text } = mockReply()
    const cleanup = await hub.subscribe(channel, reply, { lastEventId: 1 })
    const body = text()
    expect(body).toContain('event: ready')
    expect(body).toContain('"catchup":"ok"')
    expect(body).toContain('"replayFrom":2')
    expect(body).toContain('id: 2')
    expect(body).toContain('id: 3')
    expect(body).toContain(RealtimeEventType.JobSucceeded)
    // seq 1 must not be replayed
    expect(body).not.toMatch(/id: 1\nevent: job\.progress/)

    await cleanup()
  })

  it('exports default buffer bound', () => {
    expect(SSE_BUFFER_MAXLEN).toBeGreaterThan(0)
  })

  it('stop ends open SSE responses so shutdown is not blocked', async () => {
    const channel = hub.channelForJob('job_stop')
    const { reply, ended } = mockReply()
    await hub.subscribe(channel, reply)
    await hub.stop()
    expect(ended()).toBe(true)
  })
})
