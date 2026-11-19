import { useEffect, useState } from 'react'
import type { AdminChannel, AdminProxy, ChannelHealthResult } from '@vertexidea/shared'
import { Button, Input } from '@vertexidea/ui'
import styles from './channels.module.css'
import { ProxyProfileSelect } from './ProxyProfileSelect'

type Props = {
  channel: AdminChannel
  proxies: AdminProxy[]
  health: ChannelHealthResult | null
  saving: boolean
  checking: boolean
  onSave: (patch: {
    enabled?: boolean
    baseUrl?: string
    secret?: string
    proxyId?: string | null
    inboundProxyId?: string | null
  }) => Promise<unknown>
  onHealth: () => Promise<unknown>
}

/** Compact table row — one channel, no repeated card chrome. */
export function ChannelSettingsForm({
  channel,
  proxies,
  health,
  saving,
  checking,
  onSave,
  onHealth,
}: Props) {
  const [enabled, setEnabled] = useState(channel.enabled)
  const [baseUrl, setBaseUrl] = useState(channel.baseUrl)
  const [secret, setSecret] = useState('')
  const [proxyId, setProxyId] = useState(channel.proxyId ?? '')
  const [inboundProxyId, setInboundProxyId] = useState(
    channel.inboundProxyId ?? '',
  )
  const dirty =
    enabled !== channel.enabled ||
    baseUrl.trim() !== channel.baseUrl ||
    secret.trim() !== '' ||
    (proxyId || null) !== (channel.proxyId ?? null) ||
    (inboundProxyId || null) !== (channel.inboundProxyId ?? null)
  const busy = saving || checking

  useEffect(() => {
    setEnabled(channel.enabled)
    setBaseUrl(channel.baseUrl)
    setSecret('')
    setProxyId(channel.proxyId ?? '')
    setInboundProxyId(channel.inboundProxyId ?? '')
  }, [channel])

  const persist = () =>
    void onSave({
      enabled,
      baseUrl: baseUrl.trim(),
      proxyId: proxyId === '' ? null : proxyId,
      inboundProxyId: inboundProxyId === '' ? null : inboundProxyId,
      ...(secret.trim() ? { secret: secret.trim() } : {}),
    }).then(() => setSecret(''))

  return (
    <tr className={styles.channelRow}>
      <td>
        <div className={styles.channelName}>
          <span className={styles.channelTitle}>{channel.title}</span>
          <span className={styles.channelId}>{channel.id}</span>
          {channel.requiresOverseasNetwork ? (
            <span
              className={styles.networkBadge}
              title={channel.networkHint ?? '需海外网络'}
            >
              需海外网络
            </span>
          ) : null}
        </div>
      </td>
      <td>
        <label className={styles.inlineToggle}>
          <input
            type="checkbox"
            checked={enabled}
            disabled={busy}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          <span>{enabled ? '开' : '关'}</span>
        </label>
      </td>
      <td>
        <Input
          className={styles.cellInput}
          value={baseUrl}
          disabled={busy}
          onChange={(e) => setBaseUrl(e.target.value)}
          placeholder="https://"
          aria-label={`${channel.title} Base URL`}
        />
      </td>
      <td>
        <div className={styles.secretCell}>
          <Input
            className={styles.cellInput}
            type="password"
            value={secret}
            disabled={busy}
            onChange={(e) => setSecret(e.target.value)}
            placeholder={
              channel.secretConfigured ? '已配置 · 留空保留' : '粘贴密钥'
            }
            autoComplete="off"
            aria-label={`${channel.title} API 密钥`}
          />
          <span
            className={
              channel.secretConfigured ? styles.secretOk : styles.secretMiss
            }
            title={channel.secretConfigured ? '密钥已配置' : '尚未配置密钥'}
          >
            {channel.secretConfigured ? '●' : '○'}
          </span>
        </div>
      </td>
      <td>
        <ProxyProfileSelect
          proxies={proxies}
          value={proxyId}
          disabled={busy}
          ariaLabel={`${channel.title} 出站代理`}
          onChange={setProxyId}
        />
      </td>
      <td>
        <ProxyProfileSelect
          proxies={proxies}
          value={inboundProxyId}
          disabled={busy}
          ariaLabel={`${channel.title} 入站代理`}
          onChange={setInboundProxyId}
        />
      </td>
      <td className={styles.healthCell}>
        {checking ? (
          <span className={styles.healthPending} aria-live="polite">
            检测中…
          </span>
        ) : health ? (
          <span
            className={health.ok ? styles.healthOk : styles.healthBad}
            title={health.detail}
          >
            <span className={styles.healthStatus}>
              {health.ok ? '正常' : '异常'}
            </span>
            {health.detail ? (
              <span className={styles.healthDetail}>{health.detail}</span>
            ) : null}
          </span>
        ) : (
          <span className={styles.hint}>未检测</span>
        )}
      </td>
      <td>
        <div className={styles.rowActionsInline}>
          <Button
            type="button"
            size="sm"
            disabled={busy || !dirty}
            onClick={persist}
          >
            {saving ? '保存中' : '保存'}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => void onHealth()}
          >
            {checking ? '…' : '检测'}
          </Button>
        </div>
      </td>
    </tr>
  )
}
