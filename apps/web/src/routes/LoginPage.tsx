import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { assertPasswordCharset, isModuleId, stripHan } from '@vertexidea/shared'
import { Button, Field, Input } from '@vertexidea/ui'
import { ApiClientError } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { moduleIndex } from '../registry'
import { clearValidity, onInvalidZh } from './field-validity'
import styles from './login.module.css'

function safePostLoginPath(candidate: string | undefined): string {
  if (!candidate || candidate.startsWith('/login') || candidate.startsWith('/register')) {
    return '/workbench'
  }
  if (candidate.startsWith('/reset-password')) return '/workbench'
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
  const resetDone = Boolean(
    (location.state as { reset?: boolean } | null)?.reset,
  )

  const [phone, setPhone] = useState('')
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
      assertPasswordCharset(password)
      await login(phone.trim(), password)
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

  return (
    <>
      <header className={styles.header}>
        <h1 className={styles.title}>登录</h1>
        <p className={styles.sub}>使用手机号或邮箱和密码进入工作台</p>
      </header>
      <form className={styles.form} onSubmit={(e) => void onSubmit(e)}>
        <Field label="手机号或邮箱" htmlFor="login-phone">
          <Input
            id="login-phone"
            type="text"
            autoComplete="username"
            autoFocus
            value={phone}
            onChange={(ev) => {
              clearValidity(ev)
              setPhone(ev.target.value.slice(0, 320))
            }}
            onInvalid={onInvalidZh}
            required
          />
        </Field>
        <Field label="密码" htmlFor="login-password">
          <Input
            id="login-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(ev) => {
              clearValidity(ev)
              setPassword(stripHan(ev.target.value))
            }}
            onInvalid={onInvalidZh}
            required
          />
        </Field>
        {resetDone ? (
          <p className={styles.sub}>密码已重置，请使用新密码登录</p>
        ) : null}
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
        <Link to="/reset-password">忘记密码</Link>
        <span> · </span>
        还没有账号？ <Link to="/register">注册</Link>
      </p>
    </>
  )
}
