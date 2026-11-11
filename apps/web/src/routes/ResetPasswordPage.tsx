import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import {
  assertPasswordCharset,
  normalizeCnMobile,
  stripHan,
  type RecoveryChannel,
} from '@vertexidea/shared'
import { Button, Field, Input } from '@vertexidea/ui'
import { resetPassword, sendRecoveryCode } from '../api/auth'
import { ApiClientError } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { clearValidity, onInvalidZh } from './field-validity'
import styles from './login.module.css'

function codeDigits(value: string): string {
  return value.replace(/\D/g, '').slice(0, 6)
}

function plausibleAccount(value: string): boolean {
  const text = value.trim()
  if (normalizeCnMobile(text)) return true
  const email = text.toLowerCase()
  return email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

export function ResetPasswordPage() {
  const { status } = useAuth()
  const navigate = useNavigate()
  const idempotencyKey = useRef(crypto.randomUUID())

  const [account, setAccount] = useState('')
  const [channel, setChannel] = useState<RecoveryChannel>('sms')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [cooldown, setCooldown] = useState(0)
  const [sending, setSending] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [cooldown])

  if (status === 'authenticated') {
    return <Navigate to="/workbench" replace />
  }

  const onSend = async () => {
    setError(null)
    if (!plausibleAccount(account)) {
      setError('请输入手机号或邮箱')
      return
    }
    setSending(true)
    try {
      await sendRecoveryCode({ account: account.trim(), channel })
      setCooldown(60)
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : '验证码发送失败')
    } finally {
      setSending(false)
    }
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!plausibleAccount(account)) {
      setError('请输入手机号或邮箱')
      return
    }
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
      await resetPassword(
        { account: account.trim(), channel, code, newPassword: password },
        idempotencyKey.current,
      )
      navigate('/login', { replace: true, state: { reset: true } })
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : '重置失败，请重试')
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <header className={styles.header}>
        <h1 className={styles.title}>重置密码</h1>
        <p className={styles.sub}>选择把验证码发到短信或邮箱</p>
      </header>
      <form className={styles.form} onSubmit={(e) => void onSubmit(e)}>
        <Field label="手机号或邮箱" htmlFor="reset-account">
          <Input
            id="reset-account"
            type="text"
            autoComplete="username"
            autoFocus
            value={account}
            onChange={(ev) => {
              clearValidity(ev)
              setAccount(ev.target.value.slice(0, 320))
            }}
            onInvalid={onInvalidZh}
            required
          />
        </Field>
        <div className={styles.channelRow}>
          <Button
            type="button"
            variant={channel === 'sms' ? 'primary' : 'ghost'}
            onClick={() => setChannel('sms')}
          >
            短信
          </Button>
          <Button
            type="button"
            variant={channel === 'email' ? 'primary' : 'ghost'}
            onClick={() => setChannel('email')}
          >
            邮箱
          </Button>
        </div>
        <div className={styles.codeRow}>
          <Field label="验证码" htmlFor="reset-code">
            <Input
              id="reset-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(ev) => {
                clearValidity(ev)
                setCode(codeDigits(ev.target.value))
              }}
              onInvalid={onInvalidZh}
              required
            />
          </Field>
          <Button
            type="button"
            disabled={sending || cooldown > 0 || !plausibleAccount(account)}
            onClick={() => void onSend()}
          >
            {cooldown > 0 ? `${cooldown}s` : sending ? '发送中…' : '发送验证码'}
          </Button>
        </div>
        <Field label="新密码" htmlFor="reset-password">
          <Input
            id="reset-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(ev) => {
              clearValidity(ev)
              setPassword(stripHan(ev.target.value))
            }}
            onInvalid={onInvalidZh}
            minLength={8}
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
            {pending ? '提交中…' : '重置密码'}
          </Button>
        </div>
      </form>
      <p className={styles.switch}>
        <Link to="/login">返回登录</Link>
      </p>
    </>
  )
}
