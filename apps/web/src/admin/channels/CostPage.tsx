import { useCallback, useEffect, useState } from 'react'
import type {
  AdminChannel,
  AdminChannelModel,
  ChannelId,
  ModelModality,
  UpsertModelCostRequest,
} from '@vertexidea/shared'
import { IconButton, Input, Refresh } from '@vertexidea/ui'
import {
  fetchAdminChannelModels,
  fetchAdminChannels,
  putAdminChannelModelCost,
} from '../../api/admin-channels'
import { useApiGuard } from '../../hooks/useApiGuard'
import { ModalityTabs } from './shared/ModalityTabs'
import { ModelCostTable } from './shared/ModelCostTable'
import styles from './shared/channels.module.css'

function newIdemKey(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

export function CostPage() {
  const { requireToken, onError } = useApiGuard()
  const [channels, setChannels] = useState<AdminChannel[]>([])
  const [channelId, setChannelId] = useState<ChannelId | null>(null)
  const [modality, setModality] = useState<ModelModality>('text')
  const [models, setModels] = useState<AdminChannelModel[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  const loadChannels = useCallback(async () => {
    const token = requireToken()
    const page = await fetchAdminChannels(token)
    setChannels(page.items)
    setChannelId((prev) => {
      if (prev && page.items.some((c) => c.id === prev)) return prev
      return page.items[0]?.id ?? null
    })
  }, [requireToken])

  const loadModels = useCallback(async () => {
    if (!channelId) {
      setModels([])
      return
    }
    const token = requireToken()
    const page = await fetchAdminChannelModels(token, channelId, modality)
    setModels(page.items)
  }, [channelId, modality, requireToken])

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      await loadChannels()
      setError(null)
    } catch (err) {
      setError(onError(err))
    } finally {
      setLoading(false)
    }
  }, [loadChannels, onError])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    if (!channelId) return
    let cancelled = false
    void (async () => {
      try {
        await loadModels()
        if (!cancelled) setError(null)
      } catch (err) {
        if (!cancelled) setError(onError(err))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [channelId, loadModels, onError])

  const saveCost = useCallback(
    async (modelId: string, body: UpsertModelCostRequest) => {
      if (!channelId) return
      setSavingId(modelId)
      try {
        const token = requireToken()
        await putAdminChannelModelCost(
          token,
          channelId,
          modelId,
          body,
          newIdemKey('cost'),
        )
        await loadModels()
        setError(null)
      } catch (err) {
        setError(onError(err))
        throw err
      } finally {
        setSavingId(null)
      }
    },
    [channelId, loadModels, onError, requireToken],
  )

  return (
    <div className={styles.stack}>
      <div className={styles.pageHead}>
        <div className={styles.filterBar}>
          <div className={styles.seg} role="tablist" aria-label="渠道">
            {channels.map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={channelId === c.id}
                className={`${styles.segBtn}${channelId === c.id ? ` ${styles.segBtnActive}` : ''}`}
                onClick={() => setChannelId(c.id)}
              >
                {c.title}
              </button>
            ))}
          </div>
          <ModalityTabs value={modality} onChange={setModality} compact />
          <Input
            className={styles.finder}
            type="search"
            value={query}
            placeholder="搜索模型"
            aria-label="搜索模型"
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <IconButton
          icon={Refresh}
          aria-label="刷新"
          iconSize={16}
          disabled={loading || savingId != null}
          onClick={() => void reload()}
        />
      </div>
      {error ? <p className={styles.errorText}>{error}</p> : null}
      {loading ? (
        <p className={styles.stateBlock}>加载中…</p>
      ) : (
        <ModelCostTable
          modality={modality}
          models={models}
          query={query}
          savingId={savingId}
          onSave={saveCost}
        />
      )}
    </div>
  )
}
