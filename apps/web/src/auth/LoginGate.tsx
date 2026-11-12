import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Button, Dialog } from '@vertexidea/ui'

export type LoginGateRequest = {
  reason?: string
  /** Override return path after login; defaults to current location. */
  from?: string
  /** Bypass dismiss snooze (e.g. explicit topbar 登录 / session expired). */
  force?: boolean
}

type LoginGateContextValue = {
  open: boolean
  reason: string | null
  requestLogin: (opts?: LoginGateRequest) => void
  close: () => void
}

const LoginGateContext = createContext<LoginGateContextValue | null>(null)

const DEFAULT_REASON = '登录后即可使用完整功能'

export function LoginGateProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState<string | null>(null)
  const [fromPath, setFromPath] = useState<string | null>(null)
  /** After dismiss, ignore passive requestLogin until next navigation or explicit force. */
  const dismissedRef = useRef(false)
  const locationKey = `${location.pathname}${location.search}${location.hash}`
  const locationKeyRef = useRef(locationKey)
  locationKeyRef.current = locationKey

  useEffect(() => {
    dismissedRef.current = false
  }, [locationKey])

  const requestLogin = useCallback((opts?: LoginGateRequest) => {
    if (dismissedRef.current && !opts?.force) return
    const nextFrom = opts?.from ?? locationKeyRef.current
    setFromPath(nextFrom)
    setReason(opts?.reason?.trim() || DEFAULT_REASON)
    setOpen(true)
  }, [])

  const close = useCallback(() => {
    dismissedRef.current = true
    setOpen(false)
  }, [])

  const goLogin = useCallback(() => {
    const from =
      fromPath && !fromPath.startsWith('/login')
        ? fromPath
        : locationKeyRef.current
    dismissedRef.current = false
    setOpen(false)
    navigate('/login', { state: { from } })
  }, [fromPath, navigate])

  // Keep action fns stable so consumers' useEffect deps do not re-fire on open/close.
  const value = useMemo(
    () => ({ open, reason, requestLogin, close }),
    [open, reason, requestLogin, close],
  )

  return (
    <LoginGateContext.Provider value={value}>
      {children}
      <Dialog
        open={open}
        size="sm"
        title="需要登录"
        description={reason ?? DEFAULT_REASON}
        onClose={close}
        footer={
          <>
            <Button type="button" variant="ghost" onClick={close}>
              继续预览
            </Button>
            <Button type="button" variant="primary" onClick={goLogin}>
              去登录
            </Button>
          </>
        }
      />
    </LoginGateContext.Provider>
  )
}

export function useLoginGate(): LoginGateContextValue {
  const ctx = useContext(LoginGateContext)
  if (!ctx) {
    throw new Error('useLoginGate requires LoginGateProvider')
  }
  return ctx
}

/** Safe outside provider (tests / admin-only trees). */
export function useLoginGateOptional(): LoginGateContextValue | null {
  return useContext(LoginGateContext)
}
