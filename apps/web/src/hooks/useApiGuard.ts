import { useCallback, useRef } from 'react'
import { VertexErrorCode } from '@vertexidea/shared'
import { ApiClientError } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { useLoginGateOptional } from '../auth/LoginGate'
import {
  useRechargePromptOptional,
  type RechargeNotice,
} from '../shell/recharge-prompt/RechargePrompt'

function pointsNotice(err: ApiClientError): RechargeNotice | null {
  if (err.code !== VertexErrorCode.QUOTA || err.message !== '积分不足') {
    return null
  }
  const details = err.details
  if (!details || typeof details !== 'object') {
    return { balance: null, cost: null }
  }
  const row = details as { pointsBalance?: unknown; costPoints?: unknown }
  return {
    balance: typeof row.pointsBalance === 'number' ? row.pointsBalance : null,
    cost: typeof row.costPoints === 'number' ? row.costPoints : null,
  }
}

export function useApiGuard() {
  const { token, user, handleUnauthorized } = useAuth()
  const loginGate = useLoginGateOptional()
  const recharge = useRechargePromptOptional()
  const requestLoginRef = useRef(loginGate?.requestLogin)
  requestLoginRef.current = loginGate?.requestLogin
  const requestRechargeRef = useRef(recharge?.requestRecharge)
  requestRechargeRef.current = recharge?.requestRecharge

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

  const refuseIfNoPoints = useCallback((): boolean => {
    if (!user || user.pointsBalance > 0) return false
    const open = requestRechargeRef.current
    if (!open) return false
    open({ balance: user.pointsBalance, cost: null })
    return true
  }, [user])

  const onError = useCallback(
    (err: unknown): string => {
      if (err instanceof ApiClientError && err.isUnauthorized) {
        handleUnauthorized()
        // Force: session expired after dismiss should still be able to prompt again.
        requestLogin('登录状态已失效，请重新登录', true)
        return '未登录或令牌无效'
      }
      if (err instanceof ApiClientError) {
        const notice = pointsNotice(err)
        if (notice && requestRechargeRef.current) {
          requestRechargeRef.current(notice)
          return ''
        }
        return err.message
      }
      if (err instanceof Error && err.message === 'unauthorized') {
        return '未登录或令牌无效'
      }
      return '请求失败'
    },
    [handleUnauthorized, requestLogin],
  )

  return { token, requireToken, onError, requestLogin, refuseIfNoPoints }
}
