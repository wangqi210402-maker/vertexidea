import { useCallback, useEffect, useState } from 'react'
import type { SmsDeliverMode } from '@vertexidea/shared'
import { Button } from '@vertexidea/ui'
import { fetchAdminSms, saveAdminSms } from '../../api/admin-sms'
import { useApiGuard } from '../../hooks/useApiGuard'
import shell from '../admin.module.css'
import styles from './sms.module.css'

type Load = 'loading' | 'ready' | 'error'

const OPTIONS: Array<{ mode: SmsDeliverMode; title: string; detail: string }> = [
  {
    mode: 'aliyun',
    title: '重庆顶点创想科技',
    detail: '正式通道。签名已审核通过。运营商报备完成后再启用，否则短信会被退回。',
  },
  {
    mode: 'pnvs',
    title: '短信认证',
    detail: '临时通道。使用赠送签名「恒创联众」。正式通道还不能送达时用这一项。',
  },
  {
    mode: 'stub',
    title: '关闭',
    detail: '不向阿里云发送短信。',
  },
]

export function SmsSettingsPage() {
  const { requireToken, onError } = useApiGuard()
  const [load, setLoad] = useState<Load>('loading')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [mode, setMode] = useState<SmsDeliverMode>('pnvs')
  const [saving, setSaving] = useState(false)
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
    void fetchAdminSms(token)
      .then((row) => {
        setMode(row.mode)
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
    void saveAdminSms(token, { mode }, crypto.randomUUID())
      .then((row) => {
        setMode(row.mode)
        setMessage('已保存。下一条短信走这个通道，此前未使用的验证码会失效。')
      })
      .catch((err: unknown) => setError(onError(err)))
      .finally(() => setSaving(false))
  }

  return (
    <section className={shell.panel}>
      <header className={shell.panelHead}>
        <h2 className={shell.panelTitle}>短信通道</h2>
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
            <div className={styles.options} role="radiogroup" aria-label="短信通道">
              {OPTIONS.map((option) => (
                <button
                  key={option.mode}
                  type="button"
                  role="radio"
                  aria-checked={mode === option.mode}
                  className={styles.option}
                  onClick={() => setMode(option.mode)}
                >
                  <strong>{option.title}</strong>
                  <p>{option.detail}</p>
                </button>
              ))}
            </div>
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
          </>
        ) : null}
      </div>
    </section>
  )
}
