import { useState } from 'react'
import type { AdminChannelModel, ModelModality, UpsertModelPriceRequest } from '@vertexidea/shared'
import {
  billingResolutions,
  billUnitFor,
  parseTextCapabilities,
  textCapabilityLabels,
} from '@vertexidea/shared'
import { Button, Input } from '@vertexidea/ui'
import { PriceTierFields } from './PriceTierFields'
import styles from './channels.module.css'

type Draft = {
  points: string
  tiers: Record<string, string>
}

type Props = {
  modality: ModelModality
  models: AdminChannelModel[]
  saving: boolean
  onSavePrice: (modelId: string, body: UpsertModelPriceRequest) => Promise<unknown>
  onToggle: (modelId: string, enabled: boolean) => Promise<unknown>
}

const COLUMN: Record<ModelModality, string> = {
  text: '按次积分',
  image: '积分/张',
  video: '积分/秒',
  audio: '按次积分',
}

function baseline(model: AdminChannelModel): Draft {
  const priced = Object.fromEntries(
    model.priceTiers.map((tier) => [tier.resolution, String(tier.points)]),
  )
  const tiers: Record<string, string> = {}
  for (const resolution of billingResolutions(model.modality, model.capabilities)) {
    tiers[resolution] = priced[resolution] ?? ''
  }
  return { points: String(model.pricePoints), tiers }
}

function textLine(model: AdminChannelModel): string | null {
  if (model.modality !== 'text') return null
  const labels = textCapabilityLabels(parseTextCapabilities(model.capabilities))
  return labels.length > 0 ? labels.join(' · ') : '无附加能力'
}

export function ModelPriceTable({
  modality,
  models,
  saving,
  onSavePrice,
  onToggle,
}: Props) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})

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
          <th>{COLUMN[modality]}</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {models.map((model) => {
          const current = drafts[model.id] ?? baseline(model)
          const unit = billUnitFor(model.modality, model.capabilities)
          const summary = textLine(model)
          return (
            <tr key={model.id}>
              <td>
                {model.label}
                {summary ? <span className={styles.capLine}>{summary}</span> : null}
              </td>
              <td className={styles.modelKey}>{model.modelKey}</td>
              <td>
                <input
                  type="checkbox"
                  checked={model.enabled}
                  disabled={saving}
                  onChange={(e) => void onToggle(model.id, e.target.checked)}
                />
              </td>
              <td>
                {unit === 'per_call' ? (
                  <div className={styles.tierField}>
                    <Input
                      className={styles.priceInput}
                      inputMode="numeric"
                      value={current.points}
                      disabled={saving}
                      aria-label={`${model.label} 按次积分`}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [model.id]: { ...current, points: e.target.value },
                        }))
                      }
                    />
                    {model.modality !== 'text' && model.modality !== 'audio' ? (
                      <span className={styles.hint}>能力表未声明分辨率</span>
                    ) : null}
                  </div>
                ) : (
                  <PriceTierFields
                    tiers={current.tiers}
                    disabled={saving}
                    onChange={(resolution, value) =>
                      setDrafts((prev) => ({
                        ...prev,
                        [model.id]: {
                          ...current,
                          tiers: { ...current.tiers, [resolution]: value },
                        },
                      }))
                    }
                  />
                )}
              </td>
              <td>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={saving}
                  onClick={() => {
                    const body = readDraft(unit, current)
                    if (!body) return
                    void onSavePrice(model.id, body).then(() => {
                      setDrafts((prev) => {
                        const next = { ...prev }
                        delete next[model.id]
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

function readDraft(
  unit: ReturnType<typeof billUnitFor>,
  draft: Draft,
): UpsertModelPriceRequest | null {
  if (unit === 'per_call') {
    const points = Number(draft.points)
    if (!Number.isInteger(points) || points < 0) return null
    return { points }
  }
  const tiers: Record<string, number> = {}
  for (const [resolution, raw] of Object.entries(draft.tiers)) {
    const points = Number(raw)
    if (!Number.isInteger(points) || points < 0) return null
    tiers[resolution] = points
  }
  return { tiers }
}
