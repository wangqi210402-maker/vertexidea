import type {
  ProviderExecuteContext,
  ProviderExecuteResult,
  ProviderPort,
} from '../../providers/port.js'
import type { ChannelRuntimeResolver } from '../types.js'
import { apimartHealth } from './health.js'
import type { ApimartHttpConfig } from './http.js'

/**
 * APIMart adapter skeleton — health probes upstream; live execute is gated
 * until channel is enabled with a key (registry falls back to Stub otherwise).
 */
export function createApimartAdapter(
  resolve: ChannelRuntimeResolver,
): ProviderPort {
  return {
    key: 'apimart',
    async health() {
      const rt = await resolve()
      if (!rt?.enabled) return { ok: false, detail: 'Channel disabled' }
      const cfg: ApimartHttpConfig | null = rt.apiKey
        ? {
            baseUrl: rt.baseUrl,
            apiKey: rt.apiKey,
            proxyUrl: rt.proxyUrl,
          }
        : null
      return apimartHealth(cfg)
    },
    async execute(_ctx: ProviderExecuteContext): Promise<ProviderExecuteResult> {
      throw new Error(
        'apimart live execute not enabled in this phase — use Stub or enable after key wiring',
      )
    },
  }
}
