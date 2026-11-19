import { memo, useState } from 'react'
import type { ImagegenShortcutFeatureId } from '@vertexidea/shared'
import { Grid, cx } from '@vertexidea/ui'
import styles from '../imagegen.module.css'
import { workflowById } from './catalog'
import { WorkflowMoreDialog } from './WorkflowMoreDialog'

type Props = {
  ready: boolean
  pins: readonly ImagegenShortcutFeatureId[]
  visible: readonly ImagegenShortcutFeatureId[] | null
  featureKey: string
  onSelect: (id: ImagegenShortcutFeatureId) => void
}

export const WorkflowBar = memo(function WorkflowBar({
  ready,
  pins,
  visible,
  featureKey,
  onSelect,
}: Props) {
  const [open, setOpen] = useState(false)

  return (
    <nav className={styles.workflows} aria-label="生图工作流" aria-busy={!ready}>
      {ready && visible
        ? visible.map((id) => {
            const item = workflowById(id)
            if (!item) return null
            const Icon = item.icon
            const on = id === featureKey
            return (
              <button
                key={id}
                type="button"
                className={cx(styles.wf, on && styles.wfOn)}
                onClick={() => onSelect(id)}
              >
                <span className={styles.wfIcon}>
                  <Icon size={16} />
                </span>
                <span className={styles.wfMeta}>
                  <span className={styles.wfLabel}>{item.label}</span>
                  <span className={styles.wfHint}>{item.hint}</span>
                </span>
              </button>
            )
          })
        : [0, 1, 2, 3].map((index) => (
            <span
              key={index}
              className={cx(styles.wf, styles.wfPending)}
              aria-hidden="true"
            >
              <span className={styles.wfIcon} />
              <span className={styles.wfMeta}>
                <span className={cx(styles.wfSkel, styles.wfSkelShort)} />
                <span className={cx(styles.wfSkel, styles.wfSkelTiny)} />
              </span>
            </span>
          ))}
      <button
        type="button"
        className={cx(styles.wf, !ready && styles.wfPending)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-disabled={!ready}
        tabIndex={ready ? 0 : -1}
        onClick={() => {
          if (!ready) return
          setOpen(true)
        }}
      >
        <span className={styles.wfIcon}>{ready ? <Grid size={16} /> : null}</span>
        <span className={styles.wfMeta}>
          {ready ? (
            <>
              <span className={styles.wfLabel}>更多功能</span>
              <span className={styles.wfHint}>全部生图功能</span>
            </>
          ) : (
            <>
              <span className={cx(styles.wfSkel, styles.wfSkelShort)} />
              <span className={cx(styles.wfSkel, styles.wfSkelTiny)} />
            </>
          )}
        </span>
      </button>
      {open ? (
        <WorkflowMoreDialog
          pins={pins}
          onClose={() => setOpen(false)}
          onUse={(id) => {
            onSelect(id)
            setOpen(false)
          }}
        />
      ) : null}
    </nav>
  )
})
