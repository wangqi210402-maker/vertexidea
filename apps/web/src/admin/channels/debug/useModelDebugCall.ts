import { useCallback, useState } from 'react'
import type {
  AdminModelDebugRequest,
  AdminModelDebugResult,
} from '@vertexidea/shared'
import { postAdminModelDebug } from '../../../api/admin-channels'
import { useApiGuard } from '../../../hooks/useApiGuard'
import type { ModelDebugCallState } from './types'

function newIdemKey(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

/**
 * Thin wrapper around POST /api/v0/admin/models/:modelId/debug.
 * Authority stays on apps/api; this only transports + surfaces errors.
 */
export function useModelDebugCall(): ModelDebugCallState {
  const { requireToken, onError } = useApiGuard()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<AdminModelDebugResult | null>(null)

  const clear = useCallback(() => {
    setError(null)
    setResult(null)
  }, [])

  const run = useCallback(
    async (
      modelId: string,
      body: AdminModelDebugRequest = {},
    ): Promise<AdminModelDebugResult | null> => {
      if (!modelId) {
        setError('请先选择模型')
        return null
      }
      setBusy(true)
      setResult(null)
      setError(null)
      try {
        const token = requireToken()
        const next = await postAdminModelDebug(
          token,
          modelId,
          body,
          newIdemKey('model_debug'),
        )
        setResult(next)
        return next
      } catch (err) {
        setError(onError(err))
        return null
      } finally {
        setBusy(false)
      }
    },
    [requireToken, onError],
  )

  return { busy, error, result, run, clear }
}
