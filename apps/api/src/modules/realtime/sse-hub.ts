import type { FastifyReply } from 'fastify'
import type { Redis } from 'ioredis'
import { EventEmitter } from 'node:events'
import type { RealtimeEventEnvelope } from '@vertexidea/shared'

/** Wire envelope = shared realtime contract (+ seq/ts stamped here). */
export type SseEvent = RealtimeEventEnvelope

/** Approximate bound for reconnect catch-up (Redis Stream MAXLEN ~). */
export const SSE_BUFFER_MAXLEN = 256

type LocalSub = {
  channel: string
  reply: FastifyReply
  lastSeq: number
}

/**
 * Multi-instance SSE fanout via Redis Pub/Sub + bounded Stream replay.
 * Workers/API publish; nodes holding open SSE connections fan out locally.
 * Event `data:` JSON matches `@vertexidea/shared` RealtimeEventEnvelope.
 *
 * On reconnect, `Last-Event-ID` / `lastEventId` triggers ordered catch-up from
 * the per-channel Redis Stream buffer, then live Pub/Sub continues.
 */
export class SseHub {
  private readonly local = new EventEmitter()
  private readonly subs = new Map<string, Set<LocalSub>>()
  private subscriber: Redis | null = null
  private started = false

  constructor(
    private readonly redis: Redis,
    private readonly createSubscriber: () => Redis,
    private readonly bufferMaxlen: number = SSE_BUFFER_MAXLEN,
  ) {
    this.local.setMaxListeners(200)
  }

  async start(): Promise<void> {
    if (this.started) return
    this.subscriber = this.createSubscriber()
    this.subscriber.on('message', (channel: string, message: string) => {
      this.fanoutLocal(channel, message)
    })
    this.started = true
  }

  /** End live responses so `server.close()` is not stuck on SSE. */
  disconnectClients(): void {
    for (const set of this.subs.values()) {
      for (const sub of set) {
        const raw = sub.reply.raw
        try {
          if (!raw.writableEnded) raw.end()
        } catch {
          raw.destroy()
        }
      }
    }
    this.subs.clear()
  }

  async stop(): Promise<void> {
    this.disconnectClients()
    if (this.subscriber) {
      await this.subscriber.quit()
      this.subscriber = null
    }
    this.started = false
  }

  channelForJob(jobId: string): string {
    return `sse:job:${jobId}`
  }

  channelForUser(userId: string): string {
    return `sse:user:${userId}`
  }

  /** Open streams on this API process. */
  connectionStats(): { total: number; userChannels: number; jobChannels: number } {
    let total = 0
    let userChannels = 0
    let jobChannels = 0
    for (const [channel, set] of this.subs) {
      total += set.size
      if (channel.startsWith('sse:user:')) userChannels += set.size
      else if (channel.startsWith('sse:job:')) jobChannels += set.size
    }
    return { total, userChannels, jobChannels }
  }

  /** Redis Stream key holding recent envelopes for catch-up. */
  bufferKey(channel: string): string {
    return `${channel}:buf`
  }

  /** Monotonic seq counter key (shared across API/worker processes). */
  seqKey(channel: string): string {
    return `${channel}:seq`
  }

  async publish(
    channel: string,
    event: Omit<RealtimeEventEnvelope, 'seq' | 'ts'>,
  ): Promise<SseEvent> {
    const seq = await this.redis.incr(this.seqKey(channel))
    const full: SseEvent = {
      ...event,
      seq,
      ts: new Date().toISOString(),
    }
    const payload = JSON.stringify(full)
    // Bounded reconnect buffer, then live fanout.
    await this.redis.xadd(
      this.bufferKey(channel),
      'MAXLEN',
      '~',
      String(this.bufferMaxlen),
      '*',
      'event',
      payload,
    )
    await this.redis.publish(channel, payload)
    return full
  }

  /**
   * Ordered catch-up: envelopes with seq > afterSeq from the bounded stream.
   * Returns `{ events, gap }` where `gap` means the buffer no longer holds
   * afterSeq+1 (client should treat as partial reset).
   */
  async readCatchup(
    channel: string,
    afterSeq: number,
  ): Promise<{ events: SseEvent[]; gap: boolean }> {
    if (afterSeq < 0) afterSeq = 0
    const raw = await this.redis.xrange(this.bufferKey(channel), '-', '+')
    const events: SseEvent[] = []
    let oldestSeq: number | null = null

    for (const entry of raw) {
      const fields = entry[1]
      const json = fieldValue(fields, 'event')
      if (!json) continue
      let parsed: SseEvent
      try {
        parsed = JSON.parse(json) as SseEvent
      } catch {
        continue
      }
      if (typeof parsed.seq !== 'number') continue
      if (oldestSeq === null || parsed.seq < oldestSeq) oldestSeq = parsed.seq
      if (parsed.seq > afterSeq) events.push(parsed)
    }

    events.sort((a, b) => a.seq - b.seq)
    const gap =
      afterSeq > 0 &&
      oldestSeq !== null &&
      oldestSeq > afterSeq + 1
    return { events, gap }
  }

  async subscribe(
    channel: string,
    reply: FastifyReply,
    options?: { lastEventId?: number },
  ): Promise<() => Promise<void>> {
    await this.start()
    if (!this.subscriber) throw new Error('SSE subscriber not ready')

    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    })
    reply.hijack()

    const lastEventId = options?.lastEventId ?? 0
    const sub: LocalSub = {
      channel,
      reply,
      lastSeq: lastEventId,
    }

    // Replay before joining live fanout so catch-up stays ordered.
    const ready: Record<string, unknown> = { channel }
    if (lastEventId > 0) {
      const { events, gap } = await this.readCatchup(channel, lastEventId)
      if (gap) {
        ready.catchup = 'partial'
        ready.afterSeq = lastEventId
        if (events[0]) ready.replayFrom = events[0].seq
      } else if (events.length > 0) {
        ready.catchup = 'ok'
        ready.replayFrom = events[0]!.seq
      } else {
        ready.catchup = 'ok'
      }
      reply.raw.write(`event: ready\ndata: ${JSON.stringify(ready)}\n\n`)
      for (const event of events) {
        if (event.seq <= sub.lastSeq) continue
        sub.lastSeq = event.seq
        writeSseEvent(reply, event)
      }
    } else {
      reply.raw.write(`event: ready\ndata: ${JSON.stringify(ready)}\n\n`)
    }

    let set = this.subs.get(channel)
    if (!set) {
      set = new Set()
      this.subs.set(channel, set)
      await this.subscriber.subscribe(channel)
    }
    set.add(sub)

    const heartbeat = setInterval(() => {
      try {
        reply.raw.write(': heartbeat\n\n')
      } catch {
        /* closed */
      }
    }, 15000)

    const onClose = () => {
      void cleanup()
    }
    reply.raw.on('close', onClose)

    const cleanup = async () => {
      clearInterval(heartbeat)
      reply.raw.off('close', onClose)
      set?.delete(sub)
      if (set && set.size === 0) {
        this.subs.delete(channel)
        await this.subscriber?.unsubscribe(channel)
      }
    }

    return cleanup
  }

  private fanoutLocal(channel: string, message: string): void {
    let event: SseEvent
    try {
      event = JSON.parse(message) as SseEvent
    } catch {
      return
    }
    const set = this.subs.get(channel)
    if (!set) return
    for (const sub of set) {
      if (event.seq <= sub.lastSeq) continue
      sub.lastSeq = event.seq
      try {
        writeSseEvent(sub.reply, event)
      } catch {
        set.delete(sub)
      }
    }
  }
}

function writeSseEvent(reply: FastifyReply, event: SseEvent): void {
  reply.raw.write(
    `id: ${event.seq}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`,
  )
}

function fieldValue(fields: string[], name: string): string | undefined {
  for (let i = 0; i < fields.length; i += 2) {
    if (fields[i] === name) return fields[i + 1]
  }
  return undefined
}
