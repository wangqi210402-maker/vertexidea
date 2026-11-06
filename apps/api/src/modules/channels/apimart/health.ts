import { probe, type ApimartHttpConfig } from './http.js'

const OVERSEAS_HINT =
  'APIMart 需海外网络；请在代理页配置出站代理并在渠道管理中选用'

export async function apimartHealth(
  cfg: ApimartHttpConfig | null,
): Promise<{ ok: boolean; detail?: string }> {
  if (!cfg?.apiKey) return { ok: false, detail: 'API key not configured' }
  if (!cfg.baseUrl) return { ok: false, detail: 'baseUrl missing' }
  const result = await probe(cfg)
  if (result.ok) return result
  const detail = result.detail ?? 'unreachable'
  // Network / timeout style failures → remind overseas egress requirement.
  if (
    /network|fetch|timeout|ECONN|ENOTFOUND|EAI_AGAIN|aborted|unreachable/i.test(
      detail,
    )
  ) {
    return { ok: false, detail: `${detail} · ${OVERSEAS_HINT}` }
  }
  return { ok: false, detail: `${detail} · ${OVERSEAS_HINT}` }
}
