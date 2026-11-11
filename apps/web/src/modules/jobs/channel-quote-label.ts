import type { CatalogModel } from '@vertexidea/shared'
import { priceCardFromTiers, quoteChannelModel } from '@vertexidea/shared'

/** Display-only. The reserved amount is createJob's costPoints. */
export function channelQuoteLabel(
  model: CatalogModel,
  request: { resolution?: string; durationSec?: number; count?: number },
): string {
  const outcome = quoteChannelModel({
    modality: model.modality,
    capabilities: model.capabilities,
    card: priceCardFromTiers(model.pricePoints, model.priceTiers),
    request,
  })
  if (!outcome.ok) return outcome.message
  if (outcome.billUnit === 'per_second') {
    return `约 ${outcome.points} 积分（${outcome.unitPoints}/秒 × ${outcome.quantity}秒）`
  }
  return `约 ${outcome.points} 积分`
}
