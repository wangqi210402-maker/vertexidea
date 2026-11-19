import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ephemeralAfterSelect,
  normalizeImagegenShortcutIds,
  resolveVisibleShortcuts,
  shouldClearEphemeral,
  type ImagegenShortcutFeatureId,
} from '@vertexidea/shared'
import { useAuth } from '../../../auth/AuthContext'
import { getSessionToken } from '../../../auth/session'
import {
  browserSession,
  readStoredEphemeral,
  writeStoredEphemeral,
} from './slots'

/** Saved order from the account, plus a session-only slot-1 override. */
export function useWorkflowSlots(featureKey: string) {
  const { user, status } = useAuth()
  const ready = status !== 'booting' || !getSessionToken()
  const pins = useMemo(
    () => normalizeImagegenShortcutIds(user?.imagegenShortcutIds),
    [user?.imagegenShortcutIds],
  )
  const [ephemeral, setEphemeral] = useState<ImagegenShortcutFeatureId | null>(
    () => readStoredEphemeral(browserSession()),
  )
  /** Set in the click that also navigates, so a render before the route updates does not clear the choice. */
  const pendingFeature = useRef<ImagegenShortcutFeatureId | null>(null)

  useEffect(() => {
    if (!ready) return
    if (pendingFeature.current && featureKey !== pendingFeature.current) return
    pendingFeature.current = null
    if (!shouldClearEphemeral(pins, featureKey, ephemeral)) return
    writeStoredEphemeral(browserSession(), null)
    setEphemeral(null)
  }, [ready, pins, featureKey, ephemeral])

  const visible = useMemo(
    () =>
      ready ? resolveVisibleShortcuts(pins, ephemeral, featureKey) : null,
    [ready, pins, ephemeral, featureKey],
  )

  const commit = useCallback(
    (id: ImagegenShortcutFeatureId) => {
      const next = ephemeralAfterSelect(pins, id)
      pendingFeature.current = next
      writeStoredEphemeral(browserSession(), next)
      setEphemeral(next)
    },
    [pins],
  )

  return { ready, pins, visible, commit }
}
