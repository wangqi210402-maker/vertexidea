import { useCallback, useEffect, useState } from 'react'
import type {
  AdminChannel,
  AdminChannelModel,
  ChannelId,
  ModelModality,
  UpsertModelPriceRequest,
} from '@vertexidea/shared'
import { IconButton, Input, Refresh } from '@vertexidea/ui'
import {
  fetchAdminChannelModels,
  fetchAdminChannels,
  patchAdminChannelModel,
  putAdminChannelModelPrice,
} from '../../api/admin-channels'
import { useApiGuard } from '../../hooks/useApiGuard'
import { VertexImaginePricingPanel } from '../products/VertexImaginePricingPanel'
import { ModalityTabs } from './shared/ModalityTabs'
import { ModelPriceTable } from './shared/ModelPriceTable'
import styles from './shared/channels.module.css'

type PricingScope = 'channels' | 'vertex_imagine'

function newIdemKey(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

export function PricingPage() {
  const { requireToken, onError } = useApiGuard()
  const [scope, setScope] = useState<PricingScope>('channels')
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
    if (scope !== 'channels') return
    void reload()
  }, [reload, scope])

  useEffect(() => {
    if (scope !== 'channels' || !channelId) return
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
  }, [channelId, loadModels, onError, scope])

  const savePrice = useCallback(
    async (modelId: string, body: UpsertModelPriceRequest) => {
      if (!channelId) return
      setSavingId(modelId)
      try {
        const token = requireToken()
        await putAdminChannelModelPrice(
          token,
          channelId,
          modelId,
          body,
          newIdemKey('price'),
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

  const toggleModel = useCallback(
    async (modelId: string, enabled: boolean) => {
      if (!channelId) return
      setSavingId(modelId)
      try {
        const token = requireToken()
        await patchAdminChannelModel(
          token,
          channelId,
          modelId,
          { enabled },
          newIdemKey('model'),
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
          <div className={styles.seg} role="tablist" aria-label="定价范围">
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'channels'}
              className={`${styles.segBtn}${scope === 'channels' ? ` ${styles.segBtnActive}` : ''}`}
              onClick={() => setScope('channels')}
            >
              渠道模型
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'vertex_imagine'}
              className={`${styles.segBtn}${scope === 'vertex_imagine' ? ` ${styles.segBtnActive}` : ''}`}
              onClick={() => setScope('vertex_imagine')}
            >
              顶点创想
            </button>
          </div>
          {scope === 'channels' ? (
            <>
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
            </>
          ) : null}
        </div>
        {scope === 'channels' ? (
          <IconButton
            icon={Refresh}
            aria-label="刷新"
            iconSize={16}
            disabled={loading || savingId != null}
            onClick={() => void reload()}
          />
        ) : null}
      </div>

      {scope === 'vertex_imagine' ? (
        <VertexImaginePricingPanel />
      ) : (
        <>
          {error ? <p className={styles.errorText}>{error}</p> : null}
          {loading ? (
            <p className={styles.stateBlock}>加载中…</p>
          ) : (
            <ModelPriceTable
              modality={modality}
              models={models}
              query={query}
              savingId={savingId}
              onSavePrice={savePrice}
              onToggle={toggleModel}
            />
          )}
        </>
      )}
    </div>
  )
}
