import type { FeatureId, ModuleId } from './ids.js'

export type FeatureStatus = 'live' | 'skeleton' | 'hidden'

export type ModuleLayout = 'feature-tabs' | 'wizard' | 'segments' | 'none'

export type FeatureManifest = {
  id: FeatureId
  title: string
  /** Path segment under `/:moduleId/:featureId`. */
  route: string
  status: FeatureStatus
  order?: number
  description?: string
}

export type ModuleNavMeta = {
  group: string
  /** Icon key resolved by `packages/ui` icon registry. */
  icon: string
  order: number
}

export type ModuleManifest = {
  id: ModuleId
  title: string
  nav: ModuleNavMeta
  features: FeatureManifest[]
  defaultFeature?: FeatureId
  layout: ModuleLayout
}

export type ModuleRegistry = readonly ModuleManifest[]
