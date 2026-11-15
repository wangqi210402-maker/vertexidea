import { newId } from '../../infra/ids.js'
import {
  PLACEHOLDER_PNG,
  type ObjectStorePort,
} from '../../infra/object-store.js'
import { maybeRewriteMp4Faststart } from '../../infra/video-progressive.js'
import type {
  ProviderExecuteContext,
  ProviderExecuteResult,
  ProviderPort,
  ProviderRegistry,
} from './port.js'

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('已中止'))
      return
    }
    const t = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t)
        reject(new Error('已中止'))
      },
      { once: true },
    )
  })
}

/**
 * Local delayed fake provider — writes placeholder media to ObjectStore.
 */
export class StubProvider implements ProviderPort {
  readonly key = 'stub'

  constructor(private readonly objects: ObjectStorePort) {}

  async health(): Promise<{ ok: boolean; detail?: string }> {
    return { ok: true, detail: 'stub' }
  }

  async execute(ctx: ProviderExecuteContext): Promise<ProviderExecuteResult> {
    const steps = [10, 35, 60, 85, 100]
    for (const progress of steps) {
      if (ctx.signal?.aborted) throw new Error('已中止')
      await sleep(120, ctx.signal)
      await ctx.onEvent({
        type: progress >= 100 ? 'done' : 'progress',
        progress,
        message: progress >= 100 ? 'done' : `progress ${progress}%`,
      })
    }

    const kind =
      ctx.module === 'videogen'
        ? ('video' as const)
        : ctx.module === 'imagegen' || ctx.module === 'replicate'
          ? ('image' as const)
          : ('json' as const)

    const inputBag = (ctx.input ?? {}) as {
      count?: number
      expectedOutputCount?: number
    }
    const requested =
      typeof inputBag.expectedOutputCount === 'number' &&
      Number.isFinite(inputBag.expectedOutputCount)
        ? Math.trunc(inputBag.expectedOutputCount)
        : typeof inputBag.count === 'number' && Number.isFinite(inputBag.count)
          ? Math.trunc(inputBag.count)
          : 1
    const outputCount = Math.min(4, Math.max(1, requested))

    const outputs = []
    for (let i = 0; i < outputCount; i++) {
      const outId = newId('out')
      let objectKey: string | undefined
      let bucket: string | undefined
      let url: string | undefined
      let mimeType =
        kind === 'video'
          ? 'video/mp4'
          : kind === 'image'
            ? 'image/png'
            : 'application/json'

      if (kind === 'image' || kind === 'video') {
        // Stub video uses PNG bytes with video mime for display plumbing only.
        objectKey = `${ctx.orgId}/${ctx.projectId}/jobs/${ctx.jobId}/${outId}.png`
        const putBody = await maybeRewriteMp4Faststart(
          PLACEHOLDER_PNG,
          'image/png',
        )
        const put = await this.objects.put({
          key: objectKey,
          body: putBody,
          contentType: 'image/png',
        })
        bucket = put.bucket
        mimeType = 'image/png'
        url = await this.objects.getSignedUrl(objectKey)
      }

      outputs.push({
        id: outId,
        kind: kind === 'video' ? ('image' as const) : kind,
        url,
        objectKey,
        bucket,
        mimeType,
        width: kind === 'json' ? undefined : 1,
        height: kind === 'json' ? undefined : 1,
        durationMs: ctx.module === 'videogen' ? 4000 : undefined,
        meta: { feature: ctx.feature, stub: true, index: i },
      })
    }

    await ctx.onEvent({ type: 'done', progress: 100, outputs })
    return { outputs, providerRef: `stub:${ctx.jobId}` }
  }
}

export function createStubRegistry(
  objects: ObjectStorePort,
): ProviderRegistry {
  const stub = new StubProvider(objects)
  return {
    get() {
      return stub
    },
    list() {
      return [stub]
    },
  }
}
