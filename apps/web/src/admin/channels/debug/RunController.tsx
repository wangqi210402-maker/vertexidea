import { Button } from '@vertexidea/ui'
import type { RunControllerProps } from './types'
import styles from './debug.module.css'

/** Shell-owned run control — fires a real upstream debug call via the parent. */
export function RunController({
  busy,
  disabled,
  label = '测试调用',
  busyLabel = '调用中…',
  onRun,
}: RunControllerProps) {
  return (
    <div className={styles.runRow}>
      <Button
        variant="primary"
        disabled={busy || disabled}
        onClick={() => onRun()}
      >
        {busy ? busyLabel : label}
      </Button>
      {busy ? (
        <span className={styles.metaLine} role="status">
          真实上游调用进行中 · 不扣平台积分
        </span>
      ) : null}
    </div>
  )
}
