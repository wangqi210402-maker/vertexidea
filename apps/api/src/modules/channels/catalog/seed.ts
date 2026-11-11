import { eq } from 'drizzle-orm'
import {
  modelPrices,
  providerChannels,
  providerModels,
} from '@vertexidea/db'
import type { Db } from '../../../infra/pg.js'
import { APIMART_SEED } from '../apimart/models.seed.js'
import { QIXING_SEED } from '../qixing/models.seed.js'
import { DEEPSEEK_SEED } from '../deepseek/models.seed.js'
import type { ChannelSeed } from '../types.js'
import { initialPriceCard } from '../pricing/initial-price-card.js'
import {
  bindApimartToSeedProxy,
  seedEgressProxies,
} from '../egress/seed.js'

const SEEDS: ChannelSeed[] = [APIMART_SEED, QIXING_SEED, DEEPSEEK_SEED]

/**
 * Obsolete catalog rows that incorrectly treated a capability
 * (e.g. generateAudio) as a separate model. Removed on seed.
 */
const OBSOLETE_MODEL_KEYS: { channelId: string; modelKey: string }[] = [
  { channelId: 'apimart', modelKey: 'wan3.0-video-audio' },
  { channelId: 'apimart', modelKey: 'wan3.0-video-prime' },
  { channelId: 'qixing', modelKey: 'doubao-seedance-2-5-audio' },
]

function modelIdFor(channelId: string, modelKey: string): string {
  return `mdl_${channelId}_${modelKey}`.replace(/[^a-zA-Z0-9_.-]/g, '_')
}

/** Idempotent channel + model seed. Prices are inserted only for new models. */
export async function seedChannels(db: Db): Promise<void> {
  const now = new Date()

  // Egress proxies first (empty DB only) so a fresh install has an example.
  const { createdSeed } = await seedEgressProxies(db)

  // Drop capability-as-model mistakes first (prices cascade via FK or explicit).
  for (const obs of OBSOLETE_MODEL_KEYS) {
    const id = modelIdFor(obs.channelId, obs.modelKey)
    await db.delete(modelPrices).where(eq(modelPrices.modelId, id))
    await db.delete(providerModels).where(eq(providerModels.id, id))
  }

  for (const seed of SEEDS) {
    const [existing] = await db
      .select()
      .from(providerChannels)
      .where(eq(providerChannels.id, seed.id))
      .limit(1)

    const seedSettings = seed.settings ?? {}
    if (!existing) {
      await db.insert(providerChannels).values({
        id: seed.id,
        title: seed.title,
        enabled: false,
        baseUrl: seed.baseUrl,
        secretCiphertext: null,
        settingsJson: seedSettings,
        createdAt: now,
        updatedAt: now,
      })
    } else if (Object.keys(seedSettings).length > 0) {
      // Merge seed ops hints (e.g. overseas network) without wiping admin keys.
      const prev = (existing.settingsJson as Record<string, unknown>) ?? {}
      await db
        .update(providerChannels)
        .set({
          settingsJson: { ...prev, ...seedSettings },
          updatedAt: now,
        })
        .where(eq(providerChannels.id, seed.id))
    }

    for (const [i, m] of seed.models.entries()) {
      const modelId = modelIdFor(seed.id, m.modelKey)
      const [have] = await db
        .select()
        .from(providerModels)
        .where(eq(providerModels.id, modelId))
        .limit(1)
      if (!have) {
        await db.insert(providerModels).values({
          id: modelId,
          channelId: seed.id,
          modality: m.modality,
          modelKey: m.modelKey,
          label: m.label,
          enabled: true,
          capabilitiesJson: m.capabilities ?? {},
          sort: m.sort ?? (i + 1) * 10,
          createdAt: now,
          updatedAt: now,
        })
        const card = initialPriceCard({
          modality: m.modality,
          capabilities: m.capabilities ?? {},
          defaultPoints: m.defaultPoints,
          defaultTiers: m.defaultTiers,
        })
        await db.insert(modelPrices).values({
          modelId,
          billUnit: card.billUnit,
          points: card.points,
          tiersJson: card.tiers,
          note: 'seed default',
          updatedAt: now,
        })
      } else {
        // Keep admin price/enabled; refresh seed label/modality/capabilities/sort.
        await db
          .update(providerModels)
          .set({
            label: m.label,
            modality: m.modality,
            capabilitiesJson: m.capabilities ?? {},
            sort: m.sort ?? have.sort,
            updatedAt: now,
          })
          .where(eq(providerModels.id, modelId))
      }
    }
  }

  // Bind APIMart only when we just bootstrapped the example proxy — never
  // re-attach after an admin cleared proxy_id (直连) or deleted the seed row.
  if (createdSeed) {
    await bindApimartToSeedProxy(db)
  }
}
