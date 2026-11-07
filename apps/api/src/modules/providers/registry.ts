import type { ObjectStorePort } from '../../infra/object-store.js'
import type {
  ChannelService,
  ExecuteModelRef,
} from '../channels/catalog/channel-service.js'
import { createApimartAdapter } from '../channels/apimart/index.js'
import { createQixingAdapter } from '../channels/qixing/index.js'
import { createDeepseekAdapter } from '../channels/deepseek/index.js'
import type { ChannelRuntimeResolver } from '../channels/types.js'
import type {
  ProviderExecuteContext,
  ProviderExecuteResult,
  ProviderPort,
  ProviderRegistry,
} from './port.js'
import { StubProvider } from './stub.js'

export type BuildChannelAdaptersOpts = {
  objects: ObjectStorePort
  resolveModel: (opts: {
    channelId: string
    modelId?: string
    modelKey?: string
  }) => Promise<ExecuteModelRef>
}

export function buildChannelAdapters(
  resolve: (channelId: string) => ChannelRuntimeResolver,
  opts: BuildChannelAdaptersOpts,
): Map<string, ProviderPort> {
  return new Map<string, ProviderPort>([
    [
      'apimart',
      createApimartAdapter(resolve('apimart'), {
        objects: opts.objects,
        resolveModel: (m) =>
          opts.resolveModel({ channelId: 'apimart', ...m }),
      }),
    ],
    ['qixing', createQixingAdapter(resolve('qixing'))],
    ['deepseek', createDeepseekAdapter(resolve('deepseek'))],
  ])
}

/**
 * Registry:
 * - null providerKey → Stub (CI / unscoped)
 * - explicit providerKey → re-check channel/model; never Stub fake-success
 */
export function createProviderRegistry(opts: {
  objects: ObjectStorePort
  channels: ChannelService
  adapters: Map<string, ProviderPort>
}): ProviderRegistry {
  const stub = new StubProvider(opts.objects)

  return {
    get(key?: string | null): ProviderPort {
      if (!key) return stub
      const adapter = opts.adapters.get(key)
      if (!adapter) {
        return unavailableProvider(key, `Unknown channel: ${key}`)
      }
      return {
        key: adapter.key,
        health: () => adapter.health(),
        cancel: adapter.cancel?.bind(adapter),
        async execute(
          ctx: ProviderExecuteContext,
        ): Promise<ProviderExecuteResult> {
          const input = (ctx.input ?? {}) as {
            modelId?: string
            modelKey?: string
          }
          if (input.modelId || input.modelKey) {
            await opts.channels.assertRoutable({
              channelId: adapter.key,
              modelId: input.modelId,
              modelKey: input.modelKey,
            })
          } else {
            await opts.channels.assertChannelLive(adapter.key)
          }
          return adapter.execute(ctx)
        },
      }
    },
    list() {
      return [stub, ...opts.adapters.values()]
    },
  }
}

function unavailableProvider(key: string, detail: string): ProviderPort {
  return {
    key,
    async health() {
      return { ok: false, detail }
    },
    async execute() {
      throw new Error(detail)
    },
  }
}
