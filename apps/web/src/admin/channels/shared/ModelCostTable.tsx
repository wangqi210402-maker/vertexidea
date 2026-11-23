import { useState } from 'react'
import type { AdminChannelModel, ModelModality, UpsertModelCostRequest } from '@vertexidea/shared'
import {
  billingResolutions,
  billUnitFor,
  fenToYuanInput,
  yuanInputToFen,
} from '@vertexidea/shared'
import { Button } from '@vertexidea/ui'
import { PriceTierFields, RateField } from './PriceTierFields'
import styles from './channels.module.css'

type Draft = {
  fen: string
  tiers: Record<string, string>
}

type Props = {
  modality: ModelModality
  models: AdminChannelModel[]
  query: string
  savingId: string | null
  onSave: (modelId: string, body: UpsertModelCostRequest) => Promise<unknown>
}

const BILL: Record<ModelModality, string> = {
  text: '每次调用',
  image: '每张',
  video: '每秒',
  audio: '每次调用',
}

function baseline(model: AdminChannelModel): Draft {
  const saved = Object.fromEntries(
    model.costTiers.map((tier) => [tier.resolution, fenToYuanInput(tier.fen)]),
  )
  const tiers: Record<string, string> = {}
  for (const resolution of billingResolutions(model.modality, model.capabilities)) {
    tiers[resolution] = saved[resolution] ?? ''
  }
  return {
    fen: model.costSaved ? fenToYuanInput(model.costFen) : '',
    tiers,
  }
}

function sameDraft(a: Draft, b: Draft): boolean {
  if (a.fen !== b.fen) return false
  const keys = new Set([...Object.keys(a.tiers), ...Object.keys(b.tiers)])
  for (const key of keys) {
    if ((a.tiers[key] ?? '') !== (b.tiers[key] ?? '')) return false
  }
  return true
}

function pointsCaption(raw: string): string | undefined {
  const fen = yuanInputToFen(raw)
  return fen == null ? undefined : `${fen} 积分`
}

function matches(model: AdminChannelModel, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return (
    model.label.toLowerCase().includes(q) || model.modelKey.toLowerCase().includes(q)
  )
}

export function ModelCostTable({ modality, models, query, savingId, onSave }: Props) {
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
        const hints = Object.fromEntries(
          Object.entries(current.tiers).map(([resolution, raw]) => [
            resolution,
            pointsCaption(raw),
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
                setErrors((prev) => ({
                  ...prev,
                  [model.id]: '成本须为非负金额，最多两位小数',
                }))
                return
              }
              setErrors((prev) => ({ ...prev, [model.id]: '' }))
              void onSave(model.id, body).then(() => {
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
                </div>
              </div>
            </div>
            {unit === 'per_call' ? (
              <div className={styles.rateWells}>
                <RateField
                  label="按次"
                  unit="元"
                  value={current.fen}
                  caption={pointsCaption(current.fen)}
                  disabled={busy}
                  inputMode="decimal"
                  placeholder="0.00"
                  ariaLabel={`${model.label} 成本`}
                  onChange={(value) =>
                    setDrafts((prev) => {
                      const base = prev[model.id] ?? current
                      return { ...prev, [model.id]: { ...base, fen: value } }
                    })
                  }
                />
              </div>
            ) : (
              <PriceTierFields
                tiers={current.tiers}
                unitLabel="元"
                hints={hints}
                inputMode="decimal"
                placeholder="0.00"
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
): UpsertModelCostRequest | null {
  if (unit === 'per_call') {
    const fen = yuanInputToFen(draft.fen)
    if (fen == null) return null
    return { fen }
  }
  const tiers: Record<string, number> = {}
  for (const [resolution, raw] of Object.entries(draft.tiers)) {
    const fen = yuanInputToFen(raw)
    if (fen == null) return null
    tiers[resolution] = fen
  }
  return { tiers }
}
