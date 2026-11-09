import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { isModuleId } from '@vertexidea/shared'
import { Button, Field, Input } from '@vertexidea/ui'
import { ApiClientError } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { moduleIndex } from '../registry'
import styles from './login.module.css'

function safePostLoginPath(candidate: string | undefined): string {
  if (!candidate || candidate.startsWith('/login')) return '/workbench'
  if (candidate === '/workspace' || candidate.startsWith('/workspace/')) {
    return '/workbench'
  }
  if (candidate === '/admin' || candidate.startsWith('/admin/')) return candidate
  const segment = candidate.split('/').filter(Boolean)[0]
  if (segment && isModuleId(segment) && moduleIndex.byId.has(segment)) {
    return candidate
  }
  return '/workbench'
}

export function LoginPage() {
  const { status, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = safePostLoginPath(
    (location.state as { from?: string } | null)?.from,
  )

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (status === 'authenticated') {
    return <Navigate to={from} replace />
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setPending(true)
    setError(null)
    try {
      await login(email.trim(), password)
      navigate(from, { replace: true })
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : '登录失败，请重试',
      )
    } finally {
      setPending(false)
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.atmosphere} aria-hidden="true" />
      <main className={styles.panel}>
        <header className={styles.header}>
          <p className={styles.brand}>vertexidea</p>
          <h1 className={styles.title}>登录</h1>
          <p className={styles.sub}>使用账号进入工作台</p>
        </header>
        <form className={styles.form} onSubmit={(e) => void onSubmit(e)}>
          <Field label="邮箱" htmlFor="login-email">
            <Input
              id="login-email"
              type="email"
              autoComplete="username"
              autoFocus
              value={email}
              onChange={(ev) => setEmail(ev.target.value)}
              required
            />
          </Field>
          <Field label="密码" htmlFor="login-password">
            <Input
              id="login-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(ev) => setPassword(ev.target.value)}
              required
            />
          </Field>
          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}
          <div className={styles.actions}>
            <Button type="submit" variant="primary" disabled={pending}>
              {pending ? '登录中…' : '登录'}
            </Button>
          </div>
        </form>
      </main>
    </div>
  )
}
