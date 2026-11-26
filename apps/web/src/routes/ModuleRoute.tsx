import { Suspense, lazy, useEffect, useState, type ComponentType } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { resolveFeatureRoute } from '@vertexidea/shared/algo/client'
import { Page } from '@vertexidea/ui'
import {
  clearStaleChunkReloadFlag,
  reloadForStaleChunk,
} from '../lib/stale-chunk-reload'
import {
  getModuleLoader,
  moduleIndex,
  type ModulePageProps,
} from '../registry'
import { openReplicaApp } from '../replica-app'
import { ModuleRouteSkeleton } from '../shell/ModuleRouteSkeleton'
import { RouteErrorBoundary } from '../shell/RouteErrorBoundary'

const lazyCache = new Map<
  string,
  ComponentType<ModulePageProps>
>()

/** Drop a failed/ stale lazy() factory so Retry can import again. */
export function invalidateLazyModule(moduleId: string): void {
  if (!moduleId) return
  lazyCache.delete(moduleId)
}

function ReplicaHandoff() {
  useEffect(() => {
    openReplicaApp()
  }, [])
  return null
}

/**
 * Wrap a registry import so deploy-skew chunk 404s hard-reload once
 * before React.lazy surfaces the failure UI.
 */
function withStaleChunkRecovery(
  loader: () => Promise<{ default: ComponentType<ModulePageProps> }>,
): () => Promise<{ default: ComponentType<ModulePageProps> }> {
  return () =>
    loader()
      .then((mod) => {
        // Fresh chunk graph is good — allow a later deploy to auto-recover.
        clearStaleChunkReloadFlag()
        return mod
      })
      .catch((err: unknown) => {
        if (reloadForStaleChunk(err)) {
          // Page is unloading — leave the promise pending.
          return new Promise<{ default: ComponentType<ModulePageProps> }>(
            () => undefined,
          )
        }
        throw err
      })
}

function getLazyModule(moduleId: string): ComponentType<ModulePageProps> | null {
  const loader = getModuleLoader(moduleId)
  if (!loader) return null
  let Comp = lazyCache.get(moduleId)
  if (!Comp) {
    Comp = lazy(withStaleChunkRecovery(loader))
    lazyCache.set(moduleId, Comp)
  }
  return Comp
}

export function ModuleRoute() {
  const { moduleId = '', featureId } = useParams<{
    moduleId: string
    featureId?: string
  }>()
  const [lazyEpoch, setLazyEpoch] = useState(0)

  if (moduleId === 'replicate') {
    return <ReplicaHandoff />
  }

  const resolved = resolveFeatureRoute(moduleIndex, moduleId, featureId)
  const LazyPage = getLazyModule(moduleId)

  // Unknown moduleIds match `/:moduleId` before App's `*` catch-all — send home.
  if (!LazyPage) {
    return <Navigate to="/imagegen" replace />
  }

  if (!resolved) {
    return (
      <Page title="未找到" description="模块或功能不存在。">
        <p className="shore-dim">请从左侧导航进入可用模块。</p>
      </Page>
    )
  }

  if (!featureId && resolved.feature.route) {
    return <Navigate to={resolved.path} replace />
  }

  return (
    <RouteErrorBoundary
      label={moduleId}
      key={`${moduleId}:${lazyEpoch}`}
      onRetry={() => {
        invalidateLazyModule(moduleId)
        setLazyEpoch((n) => n + 1)
      }}
    >
      <Suspense fallback={<ModuleRouteSkeleton moduleId={moduleId} />}>
        <LazyPage
          module={resolved.module}
          featureId={resolved.feature.id || null}
        />
      </Suspense>
    </RouteErrorBoundary>
  )
}
