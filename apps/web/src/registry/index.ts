import type { ComponentType } from 'react'
import {
  buildModuleIndex,
  type ModuleManifest,
  type ModuleRegistry,
} from '@vertexidea/shared'
import { assetsManifest } from '../modules/assets/module.manifest'
import { helpManifest } from '../modules/help/module.manifest'
import { imagegenManifest } from '../modules/imagegen/module.manifest'
import { jobsManifest } from '../modules/jobs/module.manifest'
import { libraryManifest } from '../modules/library/module.manifest'
import { modelsManifest } from '../modules/models/module.manifest'
import { productsManifest } from '../modules/products/module.manifest'
import { profileManifest } from '../modules/profile/module.manifest'
import { walletManifest } from '../modules/wallet/module.manifest'
import { replicateManifest } from '../modules/replicate/module.manifest'
import { videogenManifest } from '../modules/videogen/module.manifest'
import { workbenchManifest } from '../modules/workbench/module.manifest'

export type ModulePageProps = {
  module: ModuleManifest
  featureId?: string | null
}

export type RegisteredModule = {
  manifest: ModuleManifest
  load: () => Promise<{ default: ComponentType<ModulePageProps> }>
}

export const moduleRegistry: ModuleRegistry = [
  workbenchManifest,
  replicateManifest,
  imagegenManifest,
  videogenManifest,
  productsManifest,
  modelsManifest,
  libraryManifest,
  assetsManifest,
  jobsManifest,
  walletManifest,
  profileManifest,
  helpManifest,
]

export const moduleIndex = buildModuleIndex(moduleRegistry)

export const registeredModules: readonly RegisteredModule[] = [
  {
    manifest: workbenchManifest,
    load: () => import('../modules/workbench/WorkbenchPage'),
  },
  {
    manifest: replicateManifest,
    load: () => import('../modules/replicate/ReplicatePage'),
  },
  {
    manifest: imagegenManifest,
    load: () => import('../modules/imagegen/ImagegenPage'),
  },
  {
    manifest: videogenManifest,
    load: () => import('../modules/videogen/VideogenPage'),
  },
  {
    manifest: productsManifest,
    load: () => import('../modules/products/ProductsPage'),
  },
  {
    manifest: modelsManifest,
    load: () => import('../modules/models/ModelsPage'),
  },
  {
    manifest: libraryManifest,
    load: () => import('../modules/library/LibraryPage'),
  },
  {
    manifest: assetsManifest,
    load: () => import('../modules/assets/AssetsPage'),
  },
  {
    manifest: jobsManifest,
    load: () => import('../modules/jobs/JobsPage'),
  },
  {
    manifest: walletManifest,
    load: () => import('../modules/wallet/WalletPage'),
  },
  {
    manifest: profileManifest,
    load: () => import('../modules/profile/ProfilePage'),
  },
  {
    manifest: helpManifest,
    load: () => import('../modules/help/HelpPage'),
  },
]

const loaders = new Map(
  registeredModules.map((entry) => [entry.manifest.id, entry.load] as const),
)

export function getModuleLoader(
  moduleId: string,
): (() => Promise<{ default: ComponentType<ModulePageProps> }>) | undefined {
  return loaders.get(moduleId as ModuleManifest['id'])
}
