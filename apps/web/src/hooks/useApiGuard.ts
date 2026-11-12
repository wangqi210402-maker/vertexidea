import { useCallback, useRef } from 'react'
import { ApiClientError } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { useLoginGateOptional } from '../auth/LoginGate'

export function useApiGuard() {
  const { token, handleUnauthorized } = useAuth()
  const loginGate = useLoginGateOptional()
  const requestLoginRef = useRef(loginGate?.requestLogin)
  requestLoginRef.current = loginGate?.requestLogin

  const requestLogin = useCallback((reason?: string, force?: boolean) => {
    requestLoginRef.current?.({
      ...(reason ? { reason } : {}),
      ...(force ? { force: true } : {}),
    })
  }, [])

  const requireToken = useCallback((): string => {
    if (!token) {
      requestLogin('登录后即可使用完整功能')
      throw new Error('unauthorized')
    }
    return token
  }, [token, requestLogin])

  const onError = useCallback(
    (err: unknown): string => {
      if (err instanceof ApiClientError && err.isUnauthorized) {
        handleUnauthorized()
        // Force: session expired after dismiss should still be able to prompt again.
        requestLogin('登录状态已失效，请重新登录', true)
        return '未登录或令牌无效'
      }
      if (err instanceof ApiClientError) return err.message
      if (err instanceof Error && err.message === 'unauthorized') {
        return '未登录或令牌无效'
      }
      return '请求失败'
    },
    [handleUnauthorized, requestLogin],
  )

  return { token, requireToken, onError, requestLogin }
}
