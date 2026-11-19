import type { AdminProxy } from '@vertexidea/shared'
import { Select } from '@vertexidea/ui'
import styles from './channels.module.css'

type Props = {
  proxies: AdminProxy[]
  value: string
  disabled?: boolean
  ariaLabel: string
  onChange: (proxyId: string) => void
}

/** Direct connect, or one egress profile. Empty value is direct. */
export function ProxyProfileSelect({
  proxies,
  value,
  disabled,
  ariaLabel,
  onChange,
}: Props) {
  return (
    <Select
      className={styles.cellSelect}
      value={value}
      disabled={disabled}
      aria-label={ariaLabel}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">直连</option>
      {proxies.map((p) => (
        <option key={p.id} value={p.id} disabled={!p.enabled}>
          {p.enabled ? p.title : `${p.title}（已禁用）`}
        </option>
      ))}
    </Select>
  )
}
