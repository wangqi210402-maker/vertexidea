import { useEffect, useRef, useState } from 'react'
import type { AdminPaySettings, UpdateAdminPaySettings } from '@vertexidea/shared'
import { fetchAdminPay, saveAdminPay } from '../../api/admin-pay'
import { ApiClientError } from '../../api/client'
import { useApiGuard } from '../../hooks/useApiGuard'
import {
  createAutoRecoverLoad,
  RECOVERING_MESSAGE,
} from '../../lib/auto-recover-load'

export type PaySecrets = {
  alipayPrivateKey: string
  alipayPublicKey: string
  wechatPrivateKey: string
  wechatPlatformCert: string
  wechatApiV3Key: string
}

const EMPTY_SECRETS: PaySecrets = {
  alipayPrivateKey: '',
  alipayPublicKey: '',
  wechatPrivateKey: '',
  wechatPlatformCert: '',
  wechatApiV3Key: '',
}

export function usePaySettings() {
  const { requireToken, onError } = useApiGuard()
  const [settings, setSettings] = useState<AdminPaySettings | null>(null)
  const [secrets, setSecrets] = useState<PaySecrets>(EMPTY_SECRETS)
  const [loading, setLoading] = useState(true)
  const [recovering, setRecovering] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const dirty = useRef(false)
  const tokenRef = useRef(requireToken)
  const onErrorRef = useRef(onError)
  tokenRef.current = requireToken
  onErrorRef.current = onError

  useEffect(() => {
    let alive = true
    const controller = createAutoRecoverLoad({
      load: async () => {
        const token = tokenRef.current()
        const row = await fetchAdminPay(token)
        if (!alive) return
        if (!dirty.current) {
          setSettings(row)
          setSecrets(EMPTY_SECRETS)
        } else {
          setSettings((prev) => (prev ? { ...prev, ...readyFlags(row) } : row))
        }
        setLoadError(null)
        setLoading(false)
      },
      onDegradedChange: (degraded) => {
        if (!alive) return
        setRecovering(degraded)
        if (degraded) setLoadError(RECOVERING_MESSAGE)
        else setLoadError((prev) => (prev === RECOVERING_MESSAGE ? null : prev))
      },
    })
    void controller.run().catch((err: unknown) => {
      if (!alive) return
      setLoading(false)
      if (err instanceof ApiClientError && err.isUnauthorized) {
        setLoadError(null)
        return
      }
      setLoadError(onErrorRef.current(err))
    })
    return () => {
      alive = false
      controller.dispose()
    }
  }, [])

  const edit = (patch: Partial<AdminPaySettings>) => {
    dirty.current = true
    setMessage(null)
    setSettings((prev) => (prev ? { ...prev, ...patch } : prev))
  }

  const editSecret = (patch: Partial<PaySecrets>) => {
    dirty.current = true
    setMessage(null)
    setSecrets((prev) => ({ ...prev, ...patch }))
  }

  const save = (secretPatch?: Partial<PaySecrets>) => {
    if (!settings) return
    setSaving(true)
    setMessage(null)
    setError(null)
    const nextSecrets = { ...secrets, ...secretPatch }
    const body: UpdateAdminPaySettings = {
      notifyBase: settings.notifyBase.trim(),
      alipayAppId: settings.alipayAppId.trim(),
      alipayGateway: settings.alipayGateway.trim(),
      wechatAppId: settings.wechatAppId.trim(),
      wechatMchId: settings.wechatMchId.trim(),
      wechatMchSerial: settings.wechatMchSerial.trim(),
      wechatPlatformSerial: settings.wechatPlatformSerial.trim(),
      wechatApiBase: settings.wechatApiBase.trim(),
      ...presentSecrets(nextSecrets),
    }
    let token: string
    try {
      token = tokenRef.current()
    } catch (err) {
      setSaving(false)
      setError(onErrorRef.current(err))
      return
    }
    void saveAdminPay(token, body, crypto.randomUUID())
      .then((row) => {
        dirty.current = false
        setSettings(row)
        setSecrets(EMPTY_SECRETS)
        setMessage('已保存')
      })
      .catch((err: unknown) => setError(onErrorRef.current(err)))
      .finally(() => setSaving(false))
  }

  return {
    settings,
    secrets,
    loading,
    recovering,
    loadError,
    saving,
    message,
    error,
    edit,
    editSecret,
    save,
  }
}

function presentSecrets(secrets: PaySecrets): Partial<PaySecrets> {
  const body: Partial<PaySecrets> = {}
  for (const key of Object.keys(secrets) as (keyof PaySecrets)[]) {
    const value = secrets[key].trim()
    if (value) body[key] = value
  }
  return body
}

function readyFlags(row: AdminPaySettings): Partial<AdminPaySettings> {
  return {
    alipayReady: row.alipayReady,
    wechatReady: row.wechatReady,
    alipayPrivateKeyConfigured: row.alipayPrivateKeyConfigured,
    alipayPublicKeyConfigured: row.alipayPublicKeyConfigured,
    wechatPrivateKeyConfigured: row.wechatPrivateKeyConfigured,
    wechatPlatformCertConfigured: row.wechatPlatformCertConfigured,
    wechatApiV3KeyConfigured: row.wechatApiV3KeyConfigured,
    pointsPerYuan: row.pointsPerYuan,
  }
}
