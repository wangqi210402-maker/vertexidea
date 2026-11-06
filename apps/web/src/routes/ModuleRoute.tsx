import { Suspense, lazy, type ComponentType } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { resolveFeatureRoute } from '@vertexidea/shared/algo/client'
import { Page } from '@vertexidea/ui'
import {
  getModuleLoader,
  moduleIndex,
  type ModulePageProps,
} from '../registry'
import styles from '../shell/shell.module.css'

function LoadingFallback() {
  return <div className={styles.loadingPane}>加载中…</div>
}

const lazyCache = new Map<
  string,
  ComponentType<ModulePageProps>
>()

function getLazyModule(moduleId: string): ComponentType<ModulePageProps> | null {
  const loader = getModuleLoader(moduleId)
  if (!loader) return null
  let Comp = lazyCache.get(moduleId)
  if (!Comp) {
    Comp = lazy(loader)
    lazyCache.set(moduleId, Comp)
  }
  return Comp
}

export function ModuleRoute() {
  const { moduleId = '', featureId } = useParams<{
    moduleId: string
    featureId?: string
  }>()

  const resolved = resolveFeatureRoute(moduleIndex, moduleId, featureId)
  const LazyPage = getLazyModule(moduleId)

  if (!resolved || !LazyPage) {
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
    <Suspense fallback={<LoadingFallback />}>
      <LazyPage
        key={moduleId}
        module={resolved.module}
        featureId={resolved.feature.id || null}
      />
    </Suspense>
  )
}
