/**
 * Bounded async queue for still-image `.thumb.webp` generation.
 * Hot paths (media sign-gets) enqueue; never await bulk sharp on the request.
 */

import type { ObjectStorePort } from './object-store.js'
import { resolveStillImageThumb } from './image-thumb.js'

const DEFAULT_CONCURRENCY = 2

type Job = {
  objects: ObjectStorePort
  objectKey: string
}

class ThumbEnsureQueue {
  private readonly pending = new Set<string>()
  private readonly queue: Job[] = []
  private active = 0

  constructor(private readonly concurrency: number = DEFAULT_CONCURRENCY) {}

  /** Schedule ensure; dedupes in-flight + queued keys. Fire-and-forget. */
  enqueue(objects: ObjectStorePort, objectKey: string): void {
    const key = objectKey.trim()
    if (!key) return
    if (this.pending.has(key)) return
    this.pending.add(key)
    this.queue.push({ objects, objectKey: key })
    this.pump()
  }

  private pump(): void {
    while (this.active < this.concurrency && this.queue.length > 0) {
      const job = this.queue.shift()!
      this.active += 1
      void this.run(job).finally(() => {
        this.active -= 1
        this.pending.delete(job.objectKey)
        this.pump()
      })
    }
  }

  private async run(job: Job): Promise<void> {
    try {
      await resolveStillImageThumb(job.objects, job.objectKey, null)
    } catch {
      /* best-effort; next sign-gets will re-enqueue */
    }
  }
}

/** Process-wide singleton — shared across sign-gets requests. */
export const thumbEnsureQueue = new ThumbEnsureQueue()
