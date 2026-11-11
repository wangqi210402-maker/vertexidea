import { useCallback, useEffect, useState } from 'react'
import { Button, Field, Input } from '@vertexidea/ui'
import {
  fetchAdminMail,
  saveAdminMail,
  sendAdminMailTest,
} from '../../api/admin-mail'
import { useApiGuard } from '../../hooks/useApiGuard'
import shell from '../admin.module.css'
import styles from './mail.module.css'

type Load = 'loading' | 'ready' | 'error'

export function MailSettingsPage() {
  const { requireToken, onError } = useApiGuard()
  const [load, setLoad] = useState<Load>('loading')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [host, setHost] = useState('')
  const [port, setPort] = useState('465')
  const [secure, setSecure] = useState(true)
  const [username, setUsername] = useState('')
  const [fromAddress, setFromAddress] = useState('')
  const [secret, setSecret] = useState('')
  const [secretConfigured, setSecretConfigured] = useState(false)
  const [testTo, setTestTo] = useState('')
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadSettings = useCallback(() => {
    setLoad('loading')
    setLoadError(null)
    let token: string
    try {
      token = requireToken()
    } catch (err) {
      setLoad('error')
      setLoadError(onError(err))
      return
    }
    void fetchAdminMail(token)
      .then((row) => {
        setHost(row.host)
        setPort(String(row.port || 465))
        setSecure(row.secure)
        setUsername(row.username)
        setFromAddress(row.fromAddress)
        setSecret('')
        setSecretConfigured(row.secretConfigured)
        setLoad('ready')
      })
      .catch((err: unknown) => {
        setLoad('error')
        setLoadError(onError(err))
      })
  }, [onError, requireToken])

  useEffect(() => {
    loadSettings()
  }, [loadSettings])

  const onSave = () => {
    setSaving(true)
    setMessage(null)
    setError(null)
    const token = requireToken()
    const body = {
      host: host.trim(),
      port: Number(port),
      secure,
      username: username.trim(),
      fromAddress: fromAddress.trim(),
      ...(secret.trim() ? { secret: secret.trim() } : {}),
    }
    void saveAdminMail(token, body, crypto.randomUUID())
      .then((row) => {
        setSecret('')
        setSecretConfigured(row.secretConfigured)
        setMessage('已保存')
      })
      .catch((err: unknown) => setError(onError(err)))
      .finally(() => setSaving(false))
  }

  const onTest = () => {
    setTesting(true)
    setMessage(null)
    setError(null)
    const token = requireToken()
    void sendAdminMailTest(token, testTo.trim(), crypto.randomUUID())
      .then(() => setMessage('测试邮件已发送'))
      .catch((err: unknown) => setError(onError(err)))
      .finally(() => setTesting(false))
  }

  return (
    <section className={shell.panel}>
      <header className={shell.panelHead}>
        <h2 className={shell.panelTitle}>SMTP</h2>
      </header>
      <div className={styles.form}>
        {load === 'loading' ? <p className={styles.note}>正在读取配置…</p> : null}
        {load === 'error' ? (
          <div className={styles.actions}>
            <p className={styles.err} role="alert">
              {loadError}
            </p>
            <Button type="button" onClick={loadSettings}>
              重试
            </Button>
          </div>
        ) : null}
        {load === 'ready' ? (
          <>
            <p className={styles.note}>
              用于注册和登录验证码。密钥只在保存时提交，页面不回显。
            </p>
            <div className={styles.row}>
              <Field label="服务器" htmlFor="mail-host">
                <Input
                  id="mail-host"
                  value={host}
                  onChange={(ev) => setHost(ev.target.value)}
                  autoComplete="off"
                  required
                />
              </Field>
              <Field label="端口" htmlFor="mail-port">
                <Input
                  id="mail-port"
                  inputMode="numeric"
                  value={port}
                  onChange={(ev) => setPort(ev.target.value.replace(/\D/g, '').slice(0, 5))}
                  required
                />
              </Field>
            </div>
            <div>
              <p className={styles.secretMeta}>加密连接</p>
              <div className={styles.secure}>
                <Button
                  type="button"
                  variant={secure ? 'primary' : 'ghost'}
                  onClick={() => setSecure(true)}
                >
                  隐式 TLS
                </Button>
                <Button
                  type="button"
                  variant={secure ? 'ghost' : 'primary'}
                  onClick={() => setSecure(false)}
                >
                  STARTTLS
                </Button>
              </div>
            </div>
            <Field label="账户" htmlFor="mail-user">
              <Input
                id="mail-user"
                value={username}
                onChange={(ev) => setUsername(ev.target.value)}
                autoComplete="off"
                required
              />
            </Field>
            <Field label="发件人" htmlFor="mail-from">
              <Input
                id="mail-from"
                type="email"
                value={fromAddress}
                onChange={(ev) => setFromAddress(ev.target.value)}
                autoComplete="off"
                required
              />
            </Field>
            <Field label="密钥" htmlFor="mail-secret">
              <Input
                id="mail-secret"
                type="password"
                value={secret}
                onChange={(ev) => setSecret(ev.target.value)}
                autoComplete="new-password"
                placeholder={secretConfigured ? '已配置，留空则不修改' : '尚未配置'}
              />
            </Field>
            <p className={styles.secretMeta}>
              {secretConfigured ? '密钥状态：已配置' : '密钥状态：未配置'}
            </p>
            {message ? <p className={styles.ok}>{message}</p> : null}
            {error ? (
              <p className={styles.err} role="alert">
                {error}
              </p>
            ) : null}
            <div className={styles.actions}>
              <Button type="button" variant="primary" disabled={saving} onClick={onSave}>
                {saving ? '保存中…' : '保存'}
              </Button>
            </div>
            <div className={styles.test}>
              <Field label="测试收件人" htmlFor="mail-test-to">
                <Input
                  id="mail-test-to"
                  type="email"
                  value={testTo}
                  onChange={(ev) => setTestTo(ev.target.value)}
                />
              </Field>
              <Button type="button" disabled={testing || !testTo.trim()} onClick={onTest}>
                {testing ? '发送中…' : '发送测试'}
              </Button>
            </div>
          </>
        ) : null}
      </div>
    </section>
  )
}
