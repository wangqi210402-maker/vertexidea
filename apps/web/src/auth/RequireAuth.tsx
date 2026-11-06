import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './AuthContext'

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
    return <Navigate to="/workbench" replace />
  }

  return <Outlet />
}
