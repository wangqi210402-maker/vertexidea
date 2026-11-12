import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './AuthContext'

/** Wait for session boot, then render children for both guest and authenticated. */
export function OptionalSession() {
  const { status } = useAuth()

  if (status === 'booting') {
    return (
      <div style={{ padding: 48, color: 'var(--vi-fg-mute)' }}>会话校验中…</div>
    )
  }

  return <Outlet />
}

/** Hard auth — keep for routes that must not render anonymously. */
export function RequireAuth() {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'booting') {
    return (
      <div style={{ padding: 48, color: 'var(--vi-fg-mute)' }}>会话校验中…</div>
    )
  }

  if (status !== 'authenticated') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  return <Outlet />
}

export function RequireAdmin() {
  const { status, user } = useAuth()
  const location = useLocation()

  if (status === 'booting') {
    return (
      <div style={{ padding: 48, color: 'var(--vi-fg-mute)' }}>会话校验中…</div>
    )
  }

  if (status !== 'authenticated') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  if (user?.role !== 'admin') {
    return <Navigate to="/imagegen" replace />
  }

  return <Outlet />
}
