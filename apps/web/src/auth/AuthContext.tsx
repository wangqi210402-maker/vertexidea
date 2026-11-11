import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Me, RegisterRequest } from '@vertexidea/shared'
import {
  login as apiLogin,
  loginWithCode as apiLoginWithCode,
  logout as apiLogout,
  registerAccount,
} from '../api/auth'
import { ApiClientError } from '../api/client'
import { fetchMe } from '../api/me'
import { clearSession, getSessionToken, setSessionToken } from './session'

type AuthStatus = 'booting' | 'anonymous' | 'authenticated'

type AuthContextValue = {
  status: AuthStatus
  token: string | null
  user: Me | null
  login: (email: string, password: string) => Promise<void>
  loginWithCode: (email: string, code: string) => Promise<void>
  register: (body: RegisterRequest, idempotencyKey: string) => Promise<void>
  logout: () => Promise<void>
  refreshMe: () => Promise<Me | null>
  setUser: (user: Me | null) => void
  handleUnauthorized: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('booting')
  const [token, setToken] = useState<string | null>(null)
  const [user, setUser] = useState<Me | null>(null)

  const handleUnauthorized = useCallback(() => {
    clearSession()
    setToken(null)
    setUser(null)
    setStatus('anonymous')
  }, [])

  const refreshMe = useCallback(async (): Promise<Me | null> => {
    const current = getSessionToken()
    if (!current) {
      setToken(null)
      setUser(null)
      setStatus('anonymous')
      return null
    }
    try {
      const me = await fetchMe(current)
      setToken(current)
      setUser(me)
      setStatus('authenticated')
      return me
    } catch (err) {
      if (err instanceof ApiClientError && err.isUnauthorized) {
        handleUnauthorized()
        return null
      }
      throw err
    }
  }, [handleUnauthorized])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const existing = getSessionToken()
      if (!existing) {
        setStatus('anonymous')
        return
      }
      // API restarts (tsx watch) briefly refuse /me — retry instead of wiping
      // a still-valid token, which was kicking users to login mid-session.
      const delays = [0, 400, 1000]
      for (let i = 0; i < delays.length; i++) {
        const wait = delays[i] ?? 0
        if (wait > 0) await new Promise((r) => window.setTimeout(r, wait))
        if (cancelled) return
        try {
          await refreshMe()
          return
        } catch (err) {
          if (err instanceof ApiClientError && err.isUnauthorized) {
            // refreshMe already cleared the session
            return
          }
          if (i === delays.length - 1) {
            // Keep token: next full reload / later refreshMe can recover.
            setStatus('anonymous')
          }
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [refreshMe])

  const applySession = useCallback((result: { token: string; user: Me }) => {
    setSessionToken(result.token)
    setToken(result.token)
    setUser(result.user)
    setStatus('authenticated')
  }, [])

  const login = useCallback(
    async (email: string, password: string) => {
      applySession(await apiLogin({ email, password }))
    },
    [applySession],
  )

  const loginWithCode = useCallback(
    async (email: string, code: string) => {
      applySession(await apiLoginWithCode({ email, code }))
    },
    [applySession],
  )

  const register = useCallback(
    async (body: RegisterRequest, idempotencyKey: string) => {
      applySession(await registerAccount(body, idempotencyKey))
    },
    [applySession],
  )

  const logout = useCallback(async () => {
    const current = getSessionToken()
    if (current) {
      try {
        await apiLogout(current)
      } catch {
        /* still clear local session */
      }
    }
    clearSession()
    setToken(null)
    setUser(null)
    setStatus('anonymous')
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      token,
      user,
      login,
      loginWithCode,
      register,
      logout,
      refreshMe,
      setUser,
      handleUnauthorized,
    }),
    [status, token, user, login, loginWithCode, register, logout, refreshMe, handleUnauthorized],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth requires AuthProvider')
  return ctx
}
