import type { DebugRunHistoryProps } from './types'
import styles from './debug.module.css'

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  } catch {
    return String(ts)
  }
}

/** Shell-owned session ops log — facts stay visible across modality swaps. */
export function DebugRunHistory({
  entries,
  activeId,
  onSelect,
}: DebugRunHistoryProps) {
  return (
    <section className={styles.opsPane} aria-label="调试历史">
      <h3 className={styles.opsTitle}>本次会话</h3>
      {entries.length === 0 ? (
        <p className={styles.empty}>暂无记录</p>
      ) : (
        <ul className={styles.historyList}>
          {entries.map((entry) => {
            const active = entry.id === activeId
            return (
              <li key={entry.id}>
                <button
                  type="button"
                  className={`${styles.historyItem}${active ? ` ${styles.historyItemActive}` : ''}`}
                  onClick={() => onSelect?.(entry)}
                >
                  <span className={styles.historyMain}>
                    {entry.modality} · {entry.modelLabel}
                  </span>
                  <span className={styles.metaLine}>
                    {entry.result.ok ? 'OK' : 'ERR'} · {formatTime(entry.at)} ·{' '}
                    {entry.result.latencyMs} ms
                    {entry.result.taskId
                      ? ` · ${entry.result.taskId.slice(0, 8)}…`
                      : ''}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
