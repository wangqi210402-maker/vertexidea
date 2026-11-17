/** First-level navigation modules. */
export const ModuleId = {
  Workbench: 'workbench',
  Replicate: 'replicate',
  Imagegen: 'imagegen',
  Videogen: 'videogen',
  /** Shoe effect-swap pipeline (backend); web module deferred. */
  Effectgen: 'effectgen',
  Products: 'products',
  Models: 'models',
  /** Auxiliary refs: models (person sets) + garments for generation. */
  Library: 'library',
  Assets: 'assets',
  Jobs: 'jobs',
  Wallet: 'wallet',
  Profile: 'profile',
  Help: 'help',
} as const

export type ModuleId = (typeof ModuleId)[keyof typeof ModuleId]

export const MODULE_IDS: readonly ModuleId[] = Object.values(ModuleId)

/**
 * Feature ids are scoped strings within a module (e.g. `creative`, `bg-replace`).
 * Not a closed enum — modules declare their own feature ids in manifests.
 */
export type FeatureId = string

export function isModuleId(value: string): value is ModuleId {
  return (MODULE_IDS as readonly string[]).includes(value)
}
