import { useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { assertPasswordCharset, stripHan } from '@vertexidea/shared'
import { Button, Field, Input } from '@vertexidea/ui'
import { ApiClientError } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { useEmailCode } from './useEmailCode'
import styles from './login.module.css'

function digits(value: string): string {
  return value.replace(/\D/g, '').slice(0, 6)
}

export function RegisterPage() {
  const { status, register } = useAuth()
  const navigate = useNavigate()
  const codeSender = useEmailCode('register')
  const idempotencyKey = useRef(crypto.randomUUID())

  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (status === 'authenticated') {
    return <Navigate to="/workbench" replace />
  }

  const onSend = async () => {
    setError(null)
    try {
      await codeSender.send(email)
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : '验证码发送失败')
    }
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    try {
      assertPasswordCharset(password)
    } catch (err) {
      setError(err instanceof Error ? err.message : '密码不能包含中文')
      return
    }
    if (password.length < 8) {
      setError('密码至少 8 位')
      return
    }
    setPending(true)
    try {
      await register(
        {
          email: email.trim(),
          code,
          password,
          ...(displayName.trim() ? { displayName: displayName.trim() } : {}),
        },
        idempotencyKey.current,
      )
      navigate('/workbench', { replace: true })
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : '注册失败，请重试')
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
          <h1 className={styles.title}>注册</h1>
          <p className={styles.sub}>验证邮箱后设置密码</p>
        </header>
        <form className={styles.form} onSubmit={(e) => void onSubmit(e)}>
          <Field label="邮箱" htmlFor="register-email">
            <Input
              id="register-email"
              type="email"
              autoComplete="email"
              autoFocus
              value={email}
              onChange={(ev) => setEmail(ev.target.value)}
              required
            />
          </Field>
          <div className={styles.codeRow}>
            <Field label="验证码" htmlFor="register-code">
              <Input
                id="register-code"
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
          <Field label="密码" htmlFor="register-password">
            <Input
              id="register-password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(ev) => setPassword(stripHan(ev.target.value))}
              minLength={8}
              required
            />
          </Field>
          <Field label="显示名" htmlFor="register-name">
            <Input
              id="register-name"
              autoComplete="nickname"
              value={displayName}
              onChange={(ev) => setDisplayName(ev.target.value)}
              placeholder="可留空，默认使用邮箱前缀"
            />
          </Field>
          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}
          <div className={styles.actions}>
            <Button type="submit" variant="primary" disabled={pending}>
              {pending ? '注册中…' : '注册并进入'}
            </Button>
          </div>
        </form>
        <p className={styles.switch}>
          已有账号？ <Link to="/login">登录</Link>
        </p>
      </main>
    </div>
  )
}
