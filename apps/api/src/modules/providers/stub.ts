import { newId } from '../../infra/ids.js'
import type {
  ProviderExecuteContext,
  ProviderExecuteResult,
  ProviderPort,
} from './port.js'

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('aborted'))
      return
    }
    const t = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t)
        reject(new Error('aborted'))
      },
      { once: true },
    )
  })
}

/**
 * Local delayed fake provider — drives SSE/quota loop without vendor SDKs.
 */
export class StubProvider implements ProviderPort {
  readonly key = 'stub'

  async health(): Promise<{ ok: boolean; detail?: string }> {
    return { ok: true, detail: 'stub' }
  }

  async execute(ctx: ProviderExecuteContext): Promise<ProviderExecuteResult> {
    const steps = [10, 35, 60, 85, 100]
    for (const progress of steps) {
      if (ctx.signal?.aborted) throw new Error('aborted')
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

    const outputs = [
      {
        id: newId('out'),
        kind,
        url:
          kind === 'json'
            ? undefined
            : `https://placeholder.vertexidea.local/stub/${ctx.jobId}`,
        mimeType:
          kind === 'video'
            ? 'video/mp4'
            : kind === 'image'
              ? 'image/jpeg'
              : 'application/json',
        width: kind === 'image' ? 1024 : undefined,
        height: kind === 'image' ? 1024 : undefined,
        durationMs: kind === 'video' ? 4000 : undefined,
        meta: { feature: ctx.feature },
      },
    ]

    await ctx.onEvent({ type: 'done', progress: 100, outputs })
    return { outputs, providerRef: `stub:${ctx.jobId}` }
  }
}

export function createStubRegistry(): {
  get(key?: string | null): ProviderPort
  list(): ProviderPort[]
} {
  const stub = new StubProvider()
  return {
    get() {
      return stub
    },
    list() {
      return [stub]
    },
  }
}
