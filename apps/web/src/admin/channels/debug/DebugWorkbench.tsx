import { useEffect, useState } from 'react'
import type { ModelModality } from '@vertexidea/shared'
import { IconButton, Refresh } from '@vertexidea/ui'
import { ModalityTabs } from '../shared/ModalityTabs'
import { AudioGenDebugPanel } from './panels/AudioGenDebugPanel'
import { ImageGenDebugPanel } from './panels/ImageGenDebugPanel'
import { TextChatDebugPanel } from './panels/TextChatDebugPanel'
import { VideoGenDebugPanel } from './panels/VideoGenDebugPanel'
import { DebugResultPane } from './DebugResultPane'
import { DebugRunHistory } from './DebugRunHistory'
import { ModelPicker } from './ModelPicker'
import type { DebugPanelBaseProps, DebugRunHistoryEntry } from './types'
import { useCatalogByModality } from './useCatalogByModality'
import { useModelDebugCall } from './useModelDebugCall'
import styles from './debug.module.css'

const HISTORY_MAX = 24

/**
 * Admin channel debug shell.
 * Owns ModalityTabs + ModelPicker + ops (result + history).
 * Modality panels own composer / params / modality preview.
 */
export function DebugWorkbench() {
  const [modality, setModality] = useState<ModelModality>('text')
  const catalog = useCatalogByModality(modality)
  const call = useModelDebugCall()
  const [history, setHistory] = useState<DebugRunHistoryEntry[]>([])
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null)

  useEffect(() => {
    call.clear()
    setActiveHistoryId(null)
  }, [modality, call.clear])

  useEffect(() => {
    if (!call.result) return
    const selected = catalog.selected
    const entry: DebugRunHistoryEntry = {
      id: `dbg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      at: Date.now(),
      modality: call.result.modality,
      modelLabel: selected
        ? `${selected.channelTitle} · ${selected.label}`
        : `${call.result.channelId}/${call.result.modelKey}`,
      result: call.result,
    }
    setHistory((prev) => [entry, ...prev].slice(0, HISTORY_MAX))
    setActiveHistoryId(entry.id)
  }, [call.result]) // eslint-disable-line react-hooks/exhaustive-deps -- append once per result

  const panelProps: DebugPanelBaseProps = {
    modality,
    catalog,
    call,
  }

  const activeEntry = activeHistoryId
    ? (history.find((e) => e.id === activeHistoryId) ?? null)
    : null
  const displayedResult = activeEntry?.result ?? call.result
  const displayedModality = activeEntry?.modality ?? modality

  const pageError = catalog.error ?? call.error

  return (
    <div className={styles.stack}>
      <div className={styles.pageHead}>
        <IconButton
          icon={Refresh}
          aria-label="刷新模型"
          iconSize={16}
          disabled={catalog.loading || call.busy}
          onClick={() => void catalog.reload()}
        />
      </div>

      {pageError ? <p className={styles.errorText}>{pageError}</p> : null}

      <div className={styles.workbench}>
        <ModalityTabs value={modality} onChange={setModality} />

        <ModelPicker
          catalog={catalog}
          disabled={call.busy}
          emptyHint={
            modality === 'audio'
              ? '当前没有可路由的独立音频模型（modality=audio）。视频同模型「开声音」（generateAudio）请到「视频」页签调试，不要在此当作音频目录行。'
              : undefined
          }
        />

        <div className={styles.layout}>
          <div className={styles.panelColumn} key={modality}>
            {modality === 'text' ? (
              <TextChatDebugPanel {...panelProps} />
            ) : null}
            {modality === 'image' ? (
              <ImageGenDebugPanel {...panelProps} />
            ) : null}
            {modality === 'video' ? (
              <VideoGenDebugPanel {...panelProps} />
            ) : null}
            {modality === 'audio' ? (
              <AudioGenDebugPanel {...panelProps} />
            ) : null}
          </div>

          <aside className={styles.opsColumn} aria-label="运维日志">
            <DebugResultPane
              result={displayedResult}
              modality={displayedModality}
            />
            <DebugRunHistory
              entries={history}
              activeId={activeHistoryId}
              onSelect={(entry) => {
                setActiveHistoryId(entry.id)
              }}
            />
          </aside>
        </div>
      </div>
    </div>
  )
}
