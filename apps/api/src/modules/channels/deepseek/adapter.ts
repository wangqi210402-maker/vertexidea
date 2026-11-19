import type {
  ProviderExecuteContext,
  ProviderExecuteResult,
  ProviderPort,
} from '../../providers/port.js'
import type { ChannelRuntimeResolver } from '../types.js'
import { deepseekHealth } from './health.js'
import type { DeepseekHttpConfig } from './http.js'

export function createDeepseekAdapter(
  resolve: ChannelRuntimeResolver,
): ProviderPort {
  return {
    key: 'deepseek',
    async health() {
      const rt = await resolve()
      if (!rt?.enabled) return { ok: false, detail: 'Channel disabled' }
      const cfg: DeepseekHttpConfig | null = rt.apiKey
        ? {
            baseUrl: rt.baseUrl,
            apiKey: rt.apiKey,
            outbound: rt.outbound,
          }
        : null
      return deepseekHealth(cfg)
    },
    async execute(_ctx: ProviderExecuteContext): Promise<ProviderExecuteResult> {
      throw new Error(
        'deepseek live execute not enabled in this phase — use Stub or enable after key wiring',
      )
    },
  }
}
