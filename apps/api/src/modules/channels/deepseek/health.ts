import { probe, type DeepseekHttpConfig } from './http.js'

export async function deepseekHealth(
  cfg: DeepseekHttpConfig | null,
): Promise<{ ok: boolean; detail?: string }> {
  if (!cfg?.apiKey) return { ok: false, detail: 'API key not configured' }
  if (!cfg.baseUrl) return { ok: false, detail: 'baseUrl missing' }
  return probe(cfg)
}
