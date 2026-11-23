import { useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { assertPasswordCharset, normalizeCnMobile, stripHan } from '@vertexidea/shared'
import { Button, Field, Input } from '@vertexidea/ui'
import { ApiClientError } from '../api/client'
import { useAuth } from '../auth/AuthContext'
import { clearValidity, onInvalidZh } from './field-validity'
import { useEmailCode } from './useEmailCode'
import { useSmsCode } from './useSmsCode'
import styles from './login.module.css'

function phoneDigits(value: string): string {
  return value.replace(/\D/g, '').slice(0, 11)
}

function codeDigits(value: string): string {
  return value.replace(/\D/g, '').slice(0, 6)
}

function inviteCodeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^23456789abcdefghjkmnpqrstuvwxyz]/g, '')
    .slice(0, 8)
}

function plausibleEmail(value: string): boolean {
  const email = value.trim().toLowerCase()
  return email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

export function RegisterPage() {
  const { status, register } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const sms = useSmsCode('register')
  const emailCode = useEmailCode('register')
  const idempotencyKey = useRef(crypto.randomUUID())

  const [mode, setMode] = useState<'phone' | 'email'>('phone')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [inviteCode, setInviteCode] = useState(() =>
    inviteCodeText(params.get('code') ?? ''),
  )
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (status === 'authenticated') {
    return <Navigate to="/imagegen" replace />
  }

  const sending = mode === 'phone' ? sms.sending : emailCode.sending
  const cooldown = mode === 'phone' ? sms.cooldown : emailCode.cooldown

  const onSend = async () => {
    setError(null)
    try {
      if (mode === 'phone') {
        if (!normalizeCnMobile(phone)) {
          setError('请输入 11 位大陆手机号')
          return
        }
        await sms.send(phone)
      } else {
        if (!plausibleEmail(email)) {
          setError('请输入有效邮箱')
          return
        }
        await emailCode.send(email)
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : '验证码发送失败')
    }
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    if (mode === 'phone' && !normalizeCnMobile(phone)) {
      setError('请输入 11 位大陆手机号')
      return
    }
    if (mode === 'email' && !plausibleEmail(email)) {
      setError('请输入有效邮箱')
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
      await register(
        mode === 'phone'
          ? {
              phone: phone.trim(),
              code,
              password,
              ...(displayName.trim() ? { displayName: displayName.trim() } : {}),
              ...(inviteCode ? { inviteCode } : {}),
            }
          : {
              email: email.trim(),
              code,
              password,
              ...(displayName.trim() ? { displayName: displayName.trim() } : {}),
              ...(inviteCode ? { inviteCode } : {}),
            },
        idempotencyKey.current,
      )
      navigate('/imagegen', { replace: true })
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : '注册失败，请重试')
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <header className={styles.header}>
        <h1 className={styles.title}>注册</h1>
        <p className={styles.sub}>
          {mode === 'phone' ? '验证手机号后设置密码' : '验证邮箱后设置密码'}
        </p>
      </header>
      <form className={styles.form} onSubmit={(e) => void onSubmit(e)}>
        {mode === 'phone' ? (
          <Field label="手机号" htmlFor="register-phone">
            <Input
              id="register-phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel"
              autoFocus
              value={phone}
              onChange={(ev) => {
                clearValidity(ev)
                setPhone(phoneDigits(ev.target.value))
              }}
              onInvalid={onInvalidZh}
              required
            />
          </Field>
        ) : (
          <Field label="邮箱" htmlFor="register-email">
            <Input
              id="register-email"
              type="email"
              autoComplete="email"
              autoFocus
              value={email}
              onChange={(ev) => {
                clearValidity(ev)
                setEmail(ev.target.value.slice(0, 320))
              }}
              onInvalid={onInvalidZh}
              required
            />
          </Field>
        )}
        <div className={styles.codeRow}>
          <Field label="验证码" htmlFor="register-code">
            <Input
              id="register-code"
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
            disabled={
              sending ||
              cooldown > 0 ||
              (mode === 'phone' ? phone.length !== 11 : !plausibleEmail(email))
            }
            onClick={() => void onSend()}
          >
            {cooldown > 0 ? `${cooldown}s` : sending ? '发送中…' : '发送验证码'}
          </Button>
        </div>
        <Field label="密码" htmlFor="register-password">
          <Input
            id="register-password"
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
        <Field label="邀请码（选填）" htmlFor="register-invite">
          <Input
            id="register-invite"
            value={inviteCode}
            autoComplete="off"
            spellCheck={false}
            maxLength={8}
            placeholder="通过邀请链接打开时会自动填入"
            onChange={(ev) => {
              clearValidity(ev)
              setInviteCode(inviteCodeText(ev.target.value))
            }}
          />
        </Field>
        <Field label="显示名" htmlFor="register-name">
          <Input
            id="register-name"
            autoComplete="nickname"
            value={displayName}
            onChange={(ev) => setDisplayName(ev.target.value)}
            placeholder={
              mode === 'phone' ? '可留空，默认使用手机号后四位' : '可留空，默认使用邮箱名'
            }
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
        <button
          type="button"
          onClick={() => {
            setMode((current) => (current === 'phone' ? 'email' : 'phone'))
            setCode('')
            setError(null)
            idempotencyKey.current = crypto.randomUUID()
          }}
        >
          {mode === 'phone' ? '使用邮箱注册' : '使用手机号注册'}
        </button>
        <span> · </span>
        已有账号？ <Link to="/login">登录</Link>
      </p>
    </>
  )
}
