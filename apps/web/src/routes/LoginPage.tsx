import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { assertPasswordCharset, isModuleId, stripHan } from '@vertexidea/shared'
import { Button, Field, Input } from '@vertexidea/ui'
import { ApiClientError } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { moduleIndex } from '../registry'
import { useEmailCode } from './useEmailCode'
import styles from './login.module.css'

function safePostLoginPath(candidate: string | undefined): string {
  if (!candidate || candidate.startsWith('/login') || candidate.startsWith('/register')) {
    return '/workbench'
  }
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

function digits(value: string): string {
  return value.replace(/\D/g, '').slice(0, 6)
}

export function LoginPage() {
  const { status, login, loginWithCode } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = safePostLoginPath(
    (location.state as { from?: string } | null)?.from,
  )
  const codeSender = useEmailCode('login')

  const [mode, setMode] = useState<'password' | 'code'>('password')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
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
      if (mode === 'password') {
        assertPasswordCharset(password)
        await login(email.trim(), password)
      } else {
        await loginWithCode(email.trim(), code)
      }
      navigate(from, { replace: true })
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : err instanceof Error
            ? err.message
            : '登录失败，请重试',
      )
    } finally {
      setPending(false)
    }
  }

  const onSend = async () => {
    setError(null)
    try {
      await codeSender.send(email)
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : '验证码发送失败')
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.atmosphere} aria-hidden="true" />
      <main className={styles.panel}>
        <header className={styles.header}>
          <p className={styles.brand}>vertexidea</p>
          <h1 className={styles.title}>登录</h1>
          <p className={styles.sub}>使用邮箱密码或邮箱验证码进入工作台</p>
        </header>
        <div className={styles.modes}>
          <Button
            type="button"
            variant={mode === 'password' ? 'primary' : 'ghost'}
            onClick={() => {
              setMode('password')
              setError(null)
            }}
          >
            密码登录
          </Button>
          <Button
            type="button"
            variant={mode === 'code' ? 'primary' : 'ghost'}
            onClick={() => {
              setMode('code')
              setError(null)
            }}
          >
            验证码登录
          </Button>
        </div>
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
          {mode === 'password' ? (
            <Field label="密码" htmlFor="login-password">
              <Input
                id="login-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(ev) => setPassword(stripHan(ev.target.value))}
                required
              />
            </Field>
          ) : (
            <div className={styles.codeRow}>
              <Field label="验证码" htmlFor="login-code">
                <Input
                  id="login-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(ev) => setCode(digits(ev.target.value))}
                  required
                />
              </Field>
              <Button
                type="button"
                disabled={codeSender.sending || codeSender.cooldown > 0 || !email.trim()}
                onClick={() => void onSend()}
              >
                {codeSender.cooldown > 0
                  ? `${codeSender.cooldown}s`
                  : codeSender.sending
                    ? '发送中…'
                    : '发送验证码'}
              </Button>
            </div>
          )}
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
        <p className={styles.switch}>
          还没有账号？ <Link to="/register">注册</Link>
        </p>
      </main>
    </div>
  )
}
