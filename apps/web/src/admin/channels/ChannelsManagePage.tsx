import { useCallback, useEffect, useState } from 'react'
import type {
  AdminChannel,
  AdminProxy,
  ChannelHealthResult,
  ChannelId,
} from '@vertexidea/shared'
import { IconButton, Refresh } from '@vertexidea/ui'
import {
  fetchAdminChannels,
  patchAdminChannel,
  postAdminChannelHealth,
} from '../../api/admin-channels'
import { fetchAdminProxies } from '../../api/admin-proxies'
import { useApiGuard } from '../../hooks/useApiGuard'
import { ChannelSettingsForm } from './shared/ChannelSettingsForm'
import styles from './shared/channels.module.css'

function newIdemKey(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

export function ChannelsManagePage() {
  const { requireToken, onError } = useApiGuard()
  const [channels, setChannels] = useState<AdminChannel[]>([])
  const [proxies, setProxies] = useState<AdminProxy[]>([])
  const [healthById, setHealthById] = useState<
    Partial<Record<ChannelId, ChannelHealthResult>>
  >({})
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState<ChannelId | null>(null)
  const [checkingId, setCheckingId] = useState<ChannelId | null>(null)

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      const token = requireToken()
      const [chPage, pxPage] = await Promise.all([
        fetchAdminChannels(token),
        fetchAdminProxies(token),
      ])
      setChannels(chPage.items)
      setProxies(pxPage.items)
      setError(null)
    } catch (err) {
      setError(onError(err))
    } finally {
      setLoading(false)
    }
  }, [onError, requireToken])

  useEffect(() => {
    void reload()
  }, [reload])

  const saveChannel = useCallback(
    async (
      channelId: ChannelId,
      patch: {
        enabled?: boolean
        baseUrl?: string
        secret?: string
        proxyId?: string | null
        inboundProxyId?: string | null
      },
    ) => {
      setSavingId(channelId)
      try {
        const token = requireToken()
        const next = await patchAdminChannel(
          token,
          channelId,
          patch,
          newIdemKey('ch'),
        )
        setChannels((prev) =>
          prev.map((c) => (c.id === channelId ? next : c)),
        )
        setError(null)
      } catch (err) {
        setError(onError(err))
        throw err
      } finally {
        setSavingId(null)
      }
    },
    [onError, requireToken],
  )

  const checkHealth = useCallback(
    async (channelId: ChannelId) => {
      setCheckingId(channelId)
      setError(null)
      try {
        const token = requireToken()
        const result = await postAdminChannelHealth(token, channelId)
        setHealthById((prev) => ({ ...prev, [channelId]: result }))
      } catch (err) {
        const message = onError(err)
        setError(message)
        setHealthById((prev) => ({
          ...prev,
          [channelId]: {
            ok: false,
            detail: message,
            checkedAt: new Date().toISOString(),
          },
        }))
      } finally {
        setCheckingId(null)
      }
    },
    [onError, requireToken],
  )

  return (
    <div className={styles.stack}>
      <div className={styles.pageHead}>
        <p className={styles.hint} style={{ margin: 0 }}>
          三渠道共用同一行结构 · 密钥只写不回显 · 出站打源站，入站只拉结果文件 · 均可档案或直连 · 连通只测出站
        </p>
        <IconButton
          icon={Refresh}
          aria-label="刷新"
          iconSize={16}
          disabled={loading || savingId != null || checkingId != null}
          onClick={() => void reload()}
        />
      </div>

      {error ? <p className={styles.errorText}>{error}</p> : null}

      {loading ? (
        <p className={styles.stateBlock}>加载中…</p>
      ) : channels.length === 0 ? (
        <p className={styles.empty}>暂无渠道，请确认 API 已 seed</p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={`${styles.table} ${styles.channelTable}`}>
            <thead>
              <tr>
                <th>渠道</th>
                <th>启用</th>
                <th>Base URL</th>
                <th>API 密钥</th>
                <th>出站代理</th>
                <th>入站代理</th>
                <th>连通</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {channels.map((channel) => (
                <ChannelSettingsForm
                  key={channel.id}
                  channel={channel}
                  proxies={proxies}
                  health={healthById[channel.id] ?? null}
                  saving={savingId === channel.id}
                  checking={checkingId === channel.id}
                  onSave={(patch) => saveChannel(channel.id, patch)}
                  onHealth={() => checkHealth(channel.id)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
