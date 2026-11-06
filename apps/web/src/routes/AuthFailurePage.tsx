import { Navigate } from 'react-router-dom'

export function AuthFailurePage() {
  return <Navigate to="/login" replace />
}
