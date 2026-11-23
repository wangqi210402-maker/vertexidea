import { Input } from '@vertexidea/ui'
import styles from './channels.module.css'

type FieldProps = {
  label: string
  unit: string
  value: string
  caption?: string
  disabled?: boolean
  inputMode?: 'numeric' | 'decimal'
  placeholder?: string
  ariaLabel: string
  onChange: (value: string) => void
}

export function RateField({
  label,
  unit,
  value,
  caption,
  disabled,
  inputMode = 'numeric',
  placeholder,
  ariaLabel,
  onChange,
}: FieldProps) {
  return (
    <label className={styles.rateWell}>
      <span className={styles.rateWellTop}>
        <span className={styles.rateWellLabel}>{label}</span>
        <span className={styles.rateUnit}>{unit}</span>
      </span>
      <Input
        className={styles.rateInput}
        inputMode={inputMode}
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.value)}
      />
      {caption != null ? <span className={styles.rateCaption}>{caption}</span> : null}
    </label>
  )
}

type Props = {
  tiers: Record<string, string>
  disabled: boolean
  onChange: (resolution: string, value: string) => void
  unitLabel?: string
  hints?: Record<string, string>
  inputMode?: 'numeric' | 'decimal'
  placeholder?: string
}

export function PriceTierFields({
  tiers,
  disabled,
  onChange,
  unitLabel = '积分',
  hints,
  inputMode = 'numeric',
  placeholder,
}: Props) {
  return (
    <div className={styles.rateWells}>
      {Object.keys(tiers).map((resolution) => (
        <RateField
          key={resolution}
          label={resolution}
          unit={unitLabel}
          value={tiers[resolution] ?? ''}
          caption={hints?.[resolution]}
          disabled={disabled}
          inputMode={inputMode}
          placeholder={placeholder}
          ariaLabel={`${resolution} ${unitLabel}`}
          onChange={(value) => onChange(resolution, value)}
        />
      ))}
    </div>
  )
}
