import { useEffect, useRef, useState } from 'react'
import type { WalletHome } from '@vertexidea/shared'
import { ApiClientError } from '../../api/client'
import { fetchWalletHome } from '../../api/wallet'
import { useApiGuard } from '../../hooks/useApiGuard'
import {
  createAutoRecoverLoad,
  RECOVERING_MESSAGE,
} from '../../lib/auto-recover-load'

export function useWalletHome() {
  const { token, onError } = useApiGuard()
  const [home, setHome] = useState<WalletHome | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [recovering, setRecovering] = useState(false)
  const reloadRef = useRef<() => void>(() => {})
  const tokenRef = useRef(token)
  tokenRef.current = token
  const onErrorRef = useRef(onError)
  onErrorRef.current = onError

  useEffect(() => {
    let alive = true
    const controller = createAutoRecoverLoad({
      load: async () => {
        const current = tokenRef.current
        if (!current) {
          if (!alive) return
          setHome(null)
          setLoading(false)
          setError(null)
          return
        }
        const next = await fetchWalletHome(current)
        if (!alive) return
        setHome(next)
        setError(null)
        setLoading(false)
      },
      onDegradedChange: (degraded) => {
        if (!alive) return
        setRecovering(degraded)
        if (degraded) setError(RECOVERING_MESSAGE)
        else setError((prev) => (prev === RECOVERING_MESSAGE ? null : prev))
      },
    })
    reloadRef.current = () => {
      void controller.run()
    }
    void controller.run().catch((err: unknown) => {
      if (!alive) return
      setLoading(false)
      if (err instanceof ApiClientError && err.isUnauthorized) {
        setError(null)
        return
      }
      setError(onErrorRef.current(err))
    })
    return () => {
      alive = false
      controller.dispose()
    }
  }, [token])

  return {
    home,
    loading,
    error,
    recovering,
    reload: () => reloadRef.current(),
  }
}
