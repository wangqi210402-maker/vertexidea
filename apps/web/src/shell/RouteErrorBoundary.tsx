import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button, Page } from '@vertexidea/ui'
import {
  clearStaleChunkReloadFlag,
  isStaleChunkError,
  reloadForStaleChunk,
} from '../lib/stale-chunk-reload'

type Props = {
  children: ReactNode
  /** Optional label for logs / aria. */
  label?: string
  /** Called before clearing error — e.g. drop a rejected lazy() factory. */
  onRetry?: () => void
}

type State = {
  error: Error | null
  /** True while a deploy-skew hard reload is in flight. */
  recovering: boolean
}

/**
 * Catches render / lazy-chunk failures so the shell does not collapse to a
 * blank white root. Stale hashed chunks after deploy auto-reload once;
 * other failures keep the manual retry UI.
 */
export class RouteErrorBoundary extends Component<Props, State> {
  state: State = { error: null, recovering: false }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    const label = this.props.label ?? 'route'
    console.error(`[RouteErrorBoundary:${label}]`, error, info.componentStack)

    if (reloadForStaleChunk(error)) {
      this.setState({ recovering: true })
    }
  }

  private retry = () => {
    const { error } = this.state
    // Soft remount cannot fix a missing hashed asset — hard reload.
    if (error && isStaleChunkError(error)) {
      clearStaleChunkReloadFlag()
      globalThis.location.reload()
      return
    }
    this.props.onRetry?.()
    this.setState({ error: null, recovering: false })
  }

  private reload = () => {
    globalThis.location.reload()
  }

  render() {
    if (!this.state.error) return this.props.children

    if (this.state.recovering) {
      return (
        <Page title="正在更新" description="检测到新版本，正在自动恢复…">
          <p style={{ color: 'var(--vi-fg-mute)' }}>请稍候</p>
        </Page>
      )
    }

    return (
      <Page title="页面加载失败" description="模块暂时无法渲染，通常刷新即可恢复。">
        <p style={{ color: 'var(--vi-fg-mute)', marginBottom: 16 }}>
          {this.state.error.message || '未知错误'}
        </p>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button type="button" variant="primary" onClick={this.retry}>
            重试
          </Button>
          <Button type="button" variant="ghost" onClick={this.reload}>
            刷新页面
          </Button>
        </div>
      </Page>
    )
  }
}
