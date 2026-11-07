import type { DebugResultPaneProps } from './types'
import { resultTone } from './mediaEvidence'
import styles from './debug.module.css'

function toneClass(tone: 'ok' | 'bad' | 'async'): string {
  const map: Record<'ok' | 'bad' | 'async', string | undefined> = {
    ok: styles.resultOk,
    bad: styles.resultBad,
    async: styles.resultAsync,
  }
  return map[tone] || ''
}

function toneLabel(
  tone: 'ok' | 'bad' | 'async',
  modality: DebugResultPaneProps['modality'],
): string {
  if (tone === 'ok') return modality === 'text' ? '成功' : '媒体就绪'
  if (tone === 'bad') return '失败'
  return '已受理 / 异步'
}

/** Shell-owned ops facts pane — always mounted; never hides latency/taskId. */
export function DebugResultPane({
  result,
  modality,
  emptyHint = '尚未发起调试调用。结果与上游摘要会出现在这里。',
}: DebugResultPaneProps) {
  if (!result) {
    return (
      <section className={styles.opsPane} aria-label="调试结果">
        <h3 className={styles.opsTitle}>运维结果</h3>
        <p className={styles.empty}>{emptyHint}</p>
      </section>
    )
  }

  const tone = resultTone(modality, result.ok, result.responsePreview)

  return (
    <section className={styles.opsPane} aria-label="调试结果">
      <h3 className={styles.opsTitle}>运维结果</h3>
      <div className={toneClass(tone)}>
        <div className={styles.resultHead}>
          <strong>{toneLabel(tone, modality)}</strong>
          <span className={styles.metaLine}>
            {result.latencyMs} ms · {result.channelId}/{result.modelKey}
            {result.upstreamStatus != null
              ? ` · HTTP ${result.upstreamStatus}`
              : ''}
            {result.taskId ? ` · task ${result.taskId}` : ''}
          </span>
        </div>
        <p className={styles.resultSummary}>{result.summary}</p>
        {tone === 'async' ? (
          <p className={styles.metaLine}>
            上游返回 JSON / 任务受理，尚无媒体 URL — 不按“生成成功”着色。
          </p>
        ) : null}
        <pre className={styles.resultPreview}>{result.responsePreview}</pre>
      </div>
    </section>
  )
}
