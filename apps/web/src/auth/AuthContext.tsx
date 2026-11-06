import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Me } from '@vertexidea/shared'
import { login as apiLogin, logout as apiLogout } from '../api/auth'
import { ApiClientError } from '../api/client'
import { fetchMe } from '../api/me'
import { clearSession, getSessionToken, setSessionToken } from './session'

type AuthStatus = 'booting' | 'anonymous' | 'authenticated'

type AuthContextValue = {
  status: AuthStatus
  token: string | null
  user: Me | null
  login: (email: string, password: string) => Promise<void>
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
    void (async () => {
      const existing = getSessionToken()
      if (!existing) {
        setStatus('anonymous')
        return
      }
      try {
        await refreshMe()
      } catch {
        setStatus('anonymous')
        clearSession()
      }
    })()
  }, [refreshMe])

  const login = useCallback(async (email: string, password: string) => {
    const result = await apiLogin({ email, password })
    setSessionToken(result.token)
    setToken(result.token)
    setUser(result.user)
    setStatus('authenticated')
  }, [])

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
      logout,
      refreshMe,
      setUser,
      handleUnauthorized,
    }),
    [status, token, user, login, logout, refreshMe, handleUnauthorized],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth requires AuthProvider')
  return ctx
}
