import { Badge, Page } from '@vertexidea/ui'
import type { ModulePageProps } from '../registry'
import styles from './skeleton.module.css'

export function SkeletonModule({
  module,
  featureId,
  hint,
}: ModulePageProps & { hint?: string }) {
  const feature = module.features.find((f) => f.id === featureId)
  return (
    <Page
      title={module.title}
      description={hint ?? '骨架页 — 功能尚未接入'}
      actions={<Badge tone="neutral">skeleton</Badge>}
    >
      <div className={styles.slot}>
        <p className={styles.slotTitle}>{feature?.title ?? module.title}</p>
        <p className={styles.slotBody}>
          此模块在 v0.0.0 为骨架占位。数据与写操作将通过 `/api/v0` 接入，客户端不做本地权威。
        </p>
      </div>
    </Page>
  )
}
