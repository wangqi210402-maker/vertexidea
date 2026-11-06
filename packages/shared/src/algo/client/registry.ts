import type { FeatureId, ModuleId } from '../../modules/ids.js'
import type {
  FeatureManifest,
  ModuleManifest,
  ModuleRegistry,
} from '../../modules/manifest.js'

export type ModuleIndex = {
  byId: ReadonlyMap<ModuleId, ModuleManifest>
  ordered: readonly ModuleManifest[]
  featureByKey: ReadonlyMap<string, FeatureManifest>
}

export type ResolvedFeatureRoute = {
  module: ModuleManifest
  feature: FeatureManifest
  path: string
}

function featureKey(moduleId: ModuleId, featureId: FeatureId): string {
  return `${moduleId}/${featureId}`
}

/**
 * Build an O(1) lookup index over module manifests for client routing.
 * Web-safe: no business authority.
 */
export function buildModuleIndex(registry: ModuleRegistry): ModuleIndex {
  const byId = new Map<ModuleId, ModuleManifest>()
  const featureByKey = new Map<string, FeatureManifest>()
  const ordered = [...registry].sort((a, b) => a.nav.order - b.nav.order)

  for (const mod of ordered) {
    byId.set(mod.id, mod)
    for (const feature of mod.features) {
      featureByKey.set(featureKey(mod.id, feature.id), feature)
    }
  }

  return { byId, ordered, featureByKey }
}

/**
 * Resolve `/:moduleId/:featureId` (or default feature when featureId omitted).
 */
export function resolveFeatureRoute(
  index: ModuleIndex,
  moduleId: string,
  featureId?: string | null,
): ResolvedFeatureRoute | null {
  const mod = index.byId.get(moduleId as ModuleId)
  if (!mod) return null

  let feature: FeatureManifest | undefined

  if (featureId) {
    feature = index.featureByKey.get(featureKey(mod.id, featureId))
    if (!feature) {
      feature = mod.features.find((f) => f.route === featureId)
    }
  } else if (mod.defaultFeature) {
    feature = index.featureByKey.get(featureKey(mod.id, mod.defaultFeature))
  } else if (mod.features.length === 1) {
    feature = mod.features[0]
  }

  if (!feature) {
    if (!featureId && mod.features.length === 0) {
      return {
        module: mod,
        feature: {
          id: '',
          title: mod.title,
          route: '',
          status: 'skeleton',
        },
        path: `/${mod.id}`,
      }
    }
    return null
  }

  const path = feature.route
    ? `/${mod.id}/${feature.route}`
    : `/${mod.id}`

  return { module: mod, feature, path }
}
