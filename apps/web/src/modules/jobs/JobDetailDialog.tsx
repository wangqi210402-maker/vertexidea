import { Badge, Dialog, Video } from '@vertexidea/ui'
import {
  statusLabel,
  statusTone,
} from './jobSlots'
import type { JobDetailRow } from './jobDetailRefs'
import styles from './job-detail.module.css'

export type JobDetailDialogProps = {
  open: boolean
  title: string
  loading: boolean
  rows: JobDetailRow[]
  onClose: () => void
  onPreviewRef: (row: JobDetailRow, refIndex: number) => void | Promise<void>
  onPreviewResult: (row: JobDetailRow) => void | Promise<void>
}

function MediaTile({
  thumbUrl,
  label,
  kind,
  disabled,
  large,
  onClick,
}: {
  thumbUrl: string | null
  label?: string
  kind: 'image' | 'video'
  disabled?: boolean
  large?: boolean
  onClick?: () => void
}) {
  return (
    <button
      type="button"
      className={[styles.tile, large ? styles.resultTile : ''].filter(Boolean).join(' ')}
      disabled={disabled || !onClick}
      aria-label={label ? `预览${label}` : '预览'}
      onClick={onClick}
    >
      {thumbUrl ? (
        <img className={styles.tileImg} src={thumbUrl} alt="" draggable={false} />
      ) : (
        <div className={styles.tilePlaceholder} aria-hidden />
      )}
      {label ? <span className={styles.tileLabel}>{label}</span> : null}
      {kind === 'video' ? (
        <span className={styles.tileBadge} aria-hidden>
          <Video size={10} />
        </span>
      ) : null}
    </button>
  )
}

export function JobDetailDialog({
  open,
  title,
  loading,
  rows,
  onClose,
  onPreviewRef,
  onPreviewResult,
}: JobDetailDialogProps) {
  return (
    <Dialog
      open={open}
      title={`任务详情 · ${title}`}
      size="lg"
      onClose={onClose}
    >
      <div className={styles.shell}>
        {loading ? (
          <p className={styles.loading}>加载中…</p>
        ) : rows.length === 0 ? (
          <p className={styles.empty}>暂无详情</p>
        ) : (
          <div className={styles.rows}>
            {rows.map((row) => {
              const canResult =
                Boolean(row.result.fullUrl) &&
                (row.result.kind === 'image' ||
                  Boolean(row.result.thumbUrl) ||
                  row.result.kind === 'video')
              return (
                <div key={row.key} className={styles.row}>
                  <div className={styles.meta}>
                    <span className={styles.index}>#{row.index}</span>
                    <Badge tone={statusTone(row.status)}>
                      {statusLabel(row.status)}
                    </Badge>
                  </div>
                  <div className={styles.refs}>
                    {row.refs.length === 0 ? (
                      <p className={styles.refEmpty}>无参考</p>
                    ) : (
                      row.refs.map((ref, i) => (
                        <MediaTile
                          key={`${row.key}-ref-${i}`}
                          thumbUrl={ref.thumbUrl?.trim() || null}
                          label={ref.label}
                          kind={ref.kind}
                          onClick={() => void onPreviewRef(row, i)}
                        />
                      ))
                    )}
                  </div>
                  <div className={styles.arrow} aria-hidden>
                    →
                  </div>
                  <div className={styles.result}>
                    <MediaTile
                      large
                      thumbUrl={row.result.thumbUrl}
                      kind={row.result.kind}
                      label={row.result.kind === 'video' ? '结果' : undefined}
                      disabled={!canResult}
                      onClick={
                        canResult
                          ? () => void onPreviewResult(row)
                          : undefined
                      }
                    />
                  </div>
                  {row.errorMessage ? (
                    <p className={styles.failNote} role="status">
                      {row.errorMessage}
                    </p>
                  ) : null}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </Dialog>
  )
}
