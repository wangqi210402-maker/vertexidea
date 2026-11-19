import type {
  ProviderExecuteContext,
  ProviderExecuteResult,
  ProviderPort,
} from '../../providers/port.js'
import type { ChannelRuntimeResolver } from '../types.js'
import { qixingHealth } from './health.js'
import type { QixingHttpConfig } from './http.js'

export function createQixingAdapter(
  resolve: ChannelRuntimeResolver,
): ProviderPort {
  return {
    key: 'qixing',
    async health() {
      const rt = await resolve()
      if (!rt?.enabled) return { ok: false, detail: 'Channel disabled' }
      const cfg: QixingHttpConfig | null = rt.apiKey
        ? {
            baseUrl: rt.baseUrl,
            apiKey: rt.apiKey,
            outbound: rt.outbound,
          }
        : null
      return qixingHealth(cfg)
    },
    async execute(_ctx: ProviderExecuteContext): Promise<ProviderExecuteResult> {
      throw new Error(
        'qixing live execute not enabled in this phase — use Stub or enable after key wiring',
      )
    },
  }
}
