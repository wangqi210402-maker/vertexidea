/**
 * Client-safe algorithm primitives (routing registry only).
 * Safe for `apps/web` to import via `@vertexidea/shared/algo/client`.
 */
export {
  buildModuleIndex,
  resolveFeatureRoute,
  type ModuleIndex,
  type ResolvedFeatureRoute,
} from './registry.js'
