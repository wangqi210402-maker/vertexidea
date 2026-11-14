import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button, Page } from '@vertexidea/ui'

type Props = {
  children: ReactNode
  /** Optional label for logs / aria. */
  label?: string
  /** Called before clearing error — e.g. drop a rejected lazy() factory. */
  onRetry?: () => void
}

type State = {
  error: Error | null
}

/**
 * Catches render / lazy-chunk failures so the shell does not collapse to a
 * blank white root (common after HMR or a momentarily broken module graph).
 */
export class RouteErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    const label = this.props.label ?? 'route'
    console.error(`[RouteErrorBoundary:${label}]`, error, info.componentStack)
  }

  private retry = () => {
    this.props.onRetry?.()
    this.setState({ error: null })
  }

  private reload = () => {
    window.location.reload()
  }

  render() {
    if (!this.state.error) return this.props.children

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
