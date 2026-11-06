import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { ApiClientError } from '../api/client'
import { useAuth } from '../auth/AuthContext'

export function useApiGuard() {
  const { token, handleUnauthorized } = useAuth()
  const navigate = useNavigate()

  const requireToken = useCallback((): string => {
    if (!token) {
      handleUnauthorized()
      navigate('/login', { replace: true })
      throw new Error('unauthorized')
    }
    return token
  }, [token, handleUnauthorized, navigate])

  const onError = useCallback(
    (err: unknown): string => {
      if (err instanceof ApiClientError && err.isUnauthorized) {
        handleUnauthorized()
        navigate('/login', { replace: true })
        return '未登录或令牌无效'
      }
      if (err instanceof ApiClientError) return err.message
      if (err instanceof Error && err.message === 'unauthorized') {
        return '未登录或令牌无效'
      }
      return '请求失败'
    },
    [handleUnauthorized, navigate],
  )

  return { token, requireToken, onError }
}
