import { useState } from 'react'
import type { AdminChannelModel } from '@vertexidea/shared'
import { Button, Input } from '@vertexidea/ui'
import styles from './channels.module.css'

type Props = {
  models: AdminChannelModel[]
  saving: boolean
  onSavePrice: (modelId: string, points: number) => Promise<unknown>
  onToggle: (modelId: string, enabled: boolean) => Promise<unknown>
}

export function ModelPriceTable({
  models,
  saving,
  onSavePrice,
  onToggle,
}: Props) {
  const [draft, setDraft] = useState<Record<string, string>>({})

  if (models.length === 0) {
    return <p className={styles.empty}>该类型暂无模型</p>
  }

  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th>名称</th>
          <th>模型键</th>
          <th>启用</th>
          <th>按次积分</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {models.map((m) => {
          const value = draft[m.id] ?? String(m.pricePoints)
          return (
            <tr key={m.id}>
              <td>{m.label}</td>
              <td className={styles.modelKey}>{m.modelKey}</td>
              <td>
                <input
                  type="checkbox"
                  checked={m.enabled}
                  disabled={saving}
                  onChange={(e) => void onToggle(m.id, e.target.checked)}
                />
              </td>
              <td>
                <Input
                  className={styles.priceInput}
                  inputMode="numeric"
                  value={value}
                  disabled={saving}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, [m.id]: e.target.value }))
                  }
                />
              </td>
              <td>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={saving}
                  onClick={() => {
                    const n = Number(value)
                    if (!Number.isInteger(n) || n < 0) return
                    void onSavePrice(m.id, n).then(() => {
                      setDraft((prev) => {
                        const next = { ...prev }
                        delete next[m.id]
                        return next
                      })
                    })
                  }}
                >
                  改价
                </Button>
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
