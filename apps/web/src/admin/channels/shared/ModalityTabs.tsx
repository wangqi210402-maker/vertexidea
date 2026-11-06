import type { ModelModality } from '@vertexidea/shared'
import styles from './channels.module.css'

const TABS: { id: ModelModality; label: string }[] = [
  { id: 'text', label: '文本' },
  { id: 'image', label: '图片' },
  { id: 'video', label: '视频' },
  { id: 'audio', label: '音频' },
]

type Props = {
  value: ModelModality
  onChange: (m: ModelModality) => void
  compact?: boolean
}

export function ModalityTabs({ value, onChange, compact }: Props) {
  if (compact) {
    return (
      <div className={styles.seg} role="tablist" aria-label="模型类型">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={value === tab.id}
            className={`${styles.segBtn}${value === tab.id ? ` ${styles.segBtnActive}` : ''}`}
            onClick={() => onChange(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
    )
  }

  return (
    <div className={styles.tabs} role="tablist" aria-label="模型类型">
      {TABS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={value === tab.id}
          className={`${styles.tab}${value === tab.id ? ` ${styles.tabActive}` : ''}`}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
}
