import { Input } from '@vertexidea/ui'
import styles from './channels.module.css'

type Props = {
  tiers: Record<string, string>
  disabled: boolean
  onChange: (resolution: string, value: string) => void
}

export function PriceTierFields({ tiers, disabled, onChange }: Props) {
  return (
    <div className={styles.tierRow}>
      {Object.keys(tiers).map((resolution) => (
        <label key={resolution} className={styles.tierField}>
          <span className={styles.tierLabel}>{resolution}</span>
          <Input
            className={styles.priceInput}
            inputMode="numeric"
            value={tiers[resolution] ?? ''}
            disabled={disabled}
            aria-label={`${resolution} 积分`}
            onChange={(e) => onChange(resolution, e.target.value)}
          />
        </label>
      ))}
    </div>
  )
}
