import { useEffect, useState, type ReactNode } from 'react'
import {
  ApiPath,
  APP_VERSION,
  releaseDiffers,
  type ReleaseInfo,
} from '@vertexidea/shared'
import { apiFetch } from '../../api/client'
import { ReleaseDialog } from './ReleaseDialog'

const POLL_MS = 60_000

export const BUNDLED_RELEASE =
  import.meta.env.VITE_APP_RELEASE?.trim() || APP_VERSION

export function ReleaseProvider({ children }: { children: ReactNode }) {
  const [remote, setRemote] = useState<string | null>(null)
  const [snoozed, setSnoozed] = useState<string | null>(null)

  useEffect(() => {
    let stop = false
    const tick = async () => {
      try {
        const data = await apiFetch<ReleaseInfo>(ApiPath.systemRelease)
        if (!stop) setRemote(data.release)
      } catch {
        /* A failed check must not interrupt the page. */
      }
    }
    void tick()
    const id = window.setInterval(() => void tick(), POLL_MS)
    const onFocus = () => {
      setSnoozed(null)
      void tick()
    }
    window.addEventListener('focus', onFocus)
    return () => {
      stop = true
      window.clearInterval(id)
      window.removeEventListener('focus', onFocus)
    }
  }, [])

  const open =
    remote != null && releaseDiffers(BUNDLED_RELEASE, remote) && snoozed !== remote

  return (
    <>
      {children}
      <ReleaseDialog
        open={open}
        onLater={() => {
          if (remote) setSnoozed(remote)
        }}
        onUpdate={() => {
          window.location.reload()
        }}
      />
    </>
  )
}
