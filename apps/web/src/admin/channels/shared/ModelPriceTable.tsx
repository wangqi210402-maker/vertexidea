import { useState } from 'react'
import type { AdminChannelModel, ModelModality, UpsertModelPriceRequest } from '@vertexidea/shared'
import {
  billingResolutions,
  billUnitFor,
  formatCostYuan,
  parseTextCapabilities,
  textCapabilityLabels,
} from '@vertexidea/shared'
import { Button } from '@vertexidea/ui'
import { PriceTierFields, RateField } from './PriceTierFields'
import styles from './channels.module.css'

type Draft = {
  points: string
  tiers: Record<string, string>
}

type Props = {
  modality: ModelModality
  models: AdminChannelModel[]
  query: string
  savingId: string | null
  onSavePrice: (modelId: string, body: UpsertModelPriceRequest) => Promise<unknown>
  onToggle: (modelId: string, enabled: boolean) => Promise<unknown>
}

const BILL: Record<ModelModality, string> = {
  text: '每次调用',
  image: '每张',
  video: '每秒',
  audio: '每次调用',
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

function sameDraft(a: Draft, b: Draft): boolean {
  if (a.points !== b.points) return false
  const keys = new Set([...Object.keys(a.tiers), ...Object.keys(b.tiers)])
  for (const key of keys) {
    if ((a.tiers[key] ?? '') !== (b.tiers[key] ?? '')) return false
  }
  return true
}

function costHint(model: AdminChannelModel, resolution?: string): string | undefined {
  if (!model.costSaved) return undefined
  if (!resolution) return formatCostYuan(model.costFen)
  const tier = model.costTiers.find((row) => row.resolution === resolution)
  return tier ? formatCostYuan(tier.fen) : undefined
}

function matches(model: AdminChannelModel, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return (
    model.label.toLowerCase().includes(q) || model.modelKey.toLowerCase().includes(q)
  )
}

function textLine(model: AdminChannelModel): string | null {
  if (model.modality !== 'text') return null
  const labels = textCapabilityLabels(parseTextCapabilities(model.capabilities))
  return labels.length > 0 ? labels.join(' · ') : null
}

export function ModelPriceTable({
  modality,
  models,
  query,
  savingId,
  onSavePrice,
  onToggle,
}: Props) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})

  if (models.length === 0) {
    return <p className={styles.empty}>该类型暂无模型</p>
  }

  const visible = models.filter((model) => matches(model, query))
  if (visible.length === 0) {
    return <p className={styles.empty}>没有匹配的模型</p>
  }

  return (
    <div className={styles.rateList}>
      {visible.map((model) => {
        const saved = baseline(model)
        const current = drafts[model.id] ?? saved
        const unit = billUnitFor(model.modality, model.capabilities)
        const busy = savingId === model.id
        const dirty = !sameDraft(current, saved)
        const summary = textLine(model)
        const hints = Object.fromEntries(
          Object.keys(current.tiers).map((resolution) => [
            resolution,
            costHint(model, resolution),
          ]),
        )
        return (
          <form
            key={model.id}
            className={styles.rateCard}
            aria-label={model.label}
            onSubmit={(event) => {
              event.preventDefault()
              const body = readDraft(unit, current)
              if (!body) {
                setErrors((prev) => ({ ...prev, [model.id]: '积分须为非负整数' }))
                return
              }
              setErrors((prev) => ({ ...prev, [model.id]: '' }))
              void onSavePrice(model.id, body).then(() => {
                setDrafts((prev) => {
                  const next = { ...prev }
                  delete next[model.id]
                  return next
                })
              })
            }}
          >
            <div className={styles.rateHead}>
              <div>
                <div className={styles.rateName}>{model.label}</div>
                <div className={styles.rateMeta}>
                  {model.modelKey} · {BILL[modality]}
                  {summary ? ` · ${summary}` : ''}
                </div>
              </div>
              <label className={styles.rateSwitch}>
                <input
                  type="checkbox"
                  checked={model.enabled}
                  disabled={busy}
                  aria-label={`${model.label} 启用`}
                  onChange={(e) => void onToggle(model.id, e.target.checked)}
                />
                <span />
              </label>
            </div>
            {unit === 'per_call' ? (
              <div className={styles.rateWells}>
                <RateField
                  label="按次"
                  unit="积分"
                  value={current.points}
                  caption={costHint(model)}
                  disabled={busy}
                  ariaLabel={`${model.label} 按次积分`}
                  onChange={(value) =>
                    setDrafts((prev) => {
                      const base = prev[model.id] ?? current
                      return { ...prev, [model.id]: { ...base, points: value } }
                    })
                  }
                />
              </div>
            ) : (
              <PriceTierFields
                tiers={current.tiers}
                hints={hints}
                disabled={busy}
                onChange={(resolution, value) =>
                  setDrafts((prev) => {
                    const base = prev[model.id] ?? current
                    return {
                      ...prev,
                      [model.id]: {
                        ...base,
                        tiers: { ...base.tiers, [resolution]: value },
                      },
                    }
                  })
                }
              />
            )}
            {model.modality !== 'text' &&
            model.modality !== 'audio' &&
            unit === 'per_call' ? (
              <p className={styles.hint}>能力表未声明分辨率，按次计价。</p>
            ) : null}
            <div className={styles.rateFoot}>
              {errors[model.id] ? (
                <span className={styles.rateError}>{errors[model.id]}</span>
              ) : null}
              <Button type="submit" size="sm" disabled={busy || !dirty}>
                {busy ? '保存中' : '保存'}
              </Button>
            </div>
          </form>
        )
      })}
    </div>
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
