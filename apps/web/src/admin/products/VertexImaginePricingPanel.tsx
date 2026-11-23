import { useCallback, useEffect, useState } from 'react'
import {
  VERTEX_PRODUCT_CATEGORY_LABEL,
  VertexProductCategory,
  formatCostBesidePrice,
  formatCostYuan,
  type AdminProductPrice,
  type PricedCostView,
} from '@vertexidea/shared'
import { Button, IconButton, Refresh } from '@vertexidea/ui'
import { RateField } from '../channels/shared/PriceTierFields'
import {
  fetchAdminProductPrices,
  putAdminProductPrice,
} from '../../api/admin-products'
import { useApiGuard } from '../../hooks/useApiGuard'
import styles from '../channels/shared/channels.module.css'

function ProductCost({ views }: { views: PricedCostView[] }) {
  if (views.length === 0) return <p className={styles.rateCaption}>未配置上游成本</p>
  return (
    <div className={styles.costBoard}>
      {views.map((view) => (
        <section key={view.id} className={styles.costPane}>
          <div className={styles.costPaneTitle}>
            {[view.title, view.basis].filter(Boolean).join(' · ')}
          </div>
          <div className={styles.costTotal}>
            <span>{view.lines.some((line) => line.scope === 'order') ? '单次任务' : '成本总价'}</span>
            <strong className={view.totalFen == null ? styles.costMissing : undefined}>
              {view.totalFen == null ? '未齐' : formatCostBesidePrice(view.totalFen)}
            </strong>
          </div>
          {view.lines.map((line) => (
            <div key={`${view.id}-${line.label}`} className={styles.costLine}>
              <span>
                {line.scope === 'order' && line.calls === 1
                  ? line.label
                  : `${line.label} ×${line.calls}`}
              </span>
              <span>{line.lineFen == null ? '未填' : formatCostYuan(line.lineFen)}</span>
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}

function newIdemKey(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

/**
 * Admin panel: 顶点创想 product per-call prices (registry ⋈ product_prices).
 * Not channel model_prices.
 */
export function VertexImaginePricingPanel() {
  const { requireToken, onError } = useApiGuard()
  const [rows, setRows] = useState<AdminProductPrice[]>([])
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>({})
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<string | null>(null)

  const load = useCallback(async () => {
    const token = requireToken()
    const page = await fetchAdminProductPrices(
      token,
      VertexProductCategory.VertexImagine,
    )
    setRows(page.items)
    setDrafts(
      Object.fromEntries(
        page.items.map((row) => [
          row.code,
          Object.fromEntries(
            row.tiers.map((tier) => [
              tier.resolution,
              tier.points == null ? '' : String(tier.points),
            ]),
          ),
        ]),
      ),
    )
  }, [requireToken])

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      await load()
      setError(null)
    } catch (err) {
      setError(onError(err))
    } finally {
      setLoading(false)
    }
  }, [load, onError])

  useEffect(() => {
    void reload()
  }, [reload])

  const save = useCallback(
    async (code: string) => {
      const raw = drafts[code] ?? {}
      const tiers: Record<string, number> = {}
      for (const [resolution, text] of Object.entries(raw)) {
        if (!/^\d+$/.test(text.trim())) {
          setError(`请填写 ${resolution} 的积分`)
          return
        }
        tiers[resolution] = Number(text)
      }
      setSaving(code)
      try {
        const token = requireToken()
        await putAdminProductPrice(
          token,
          code,
          { tiers },
          newIdemKey('product-price'),
        )
        await load()
        setError(null)
      } catch (err) {
        setError(onError(err))
      } finally {
        setSaving(null)
      }
    },
    [drafts, load, onError, requireToken],
  )

  const toggle = useCallback(
    async (row: AdminProductPrice) => {
      setSaving(row.code)
      try {
        const token = requireToken()
        await putAdminProductPrice(
          token,
          row.code,
          {
            tiers: Object.fromEntries(
              row.tiers.map((tier) => [tier.resolution, tier.points ?? 0]),
            ),
            enabled: !row.enabled,
          },
          newIdemKey('product-enable'),
        )
        await load()
        setError(null)
      } catch (err) {
        setError(onError(err))
      } finally {
        setSaving(null)
      }
    },
    [load, onError, requireToken],
  )

  return (
    <div className={styles.stack}>
      <div className={styles.pageHead}>
        <p className={styles.stateBlock} style={{ margin: 0 }}>
          {VERTEX_PRODUCT_CATEGORY_LABEL.vertex_imagine}
          ：按次售价按清晰度分开，对应这一次任务在该清晰度下的成本。多张图会拆成多次任务；识别整单只跑一次，不乘进每次任务。
        </p>
        <IconButton
          icon={Refresh}
          aria-label="刷新"
          iconSize={16}
          disabled={loading || saving != null}
          onClick={() => void reload()}
        />
      </div>

      {error ? <p className={styles.errorText}>{error}</p> : null}

      {loading ? (
        <p className={styles.stateBlock}>加载中…</p>
      ) : (
        <div className={styles.rateList}>
          {rows.map((row) => {
            const draft = drafts[row.code] ?? {}
            const dirty = row.tiers.some(
              (tier) =>
                (draft[tier.resolution] ?? '') !==
                (tier.points == null ? '' : String(tier.points)),
            )
            const busy = saving === row.code
            return (
              <form
                key={row.code}
                className={`${styles.rateCard} ${styles.productCard}`}
                aria-label={row.name}
                onSubmit={(event) => {
                  event.preventDefault()
                  void save(row.code)
                }}
              >
                <div className={styles.rateHead}>
                  <div>
                    <div className={styles.rateName}>{row.name}</div>
                    <div className={styles.rateMeta}>{row.code}</div>
                  </div>
                  <label className={styles.rateSwitch}>
                    <input
                      type="checkbox"
                      checked={row.enabled}
                      disabled={busy}
                      aria-label={`${row.name} 启用`}
                      onChange={() => void toggle(row)}
                    />
                    <span />
                  </label>
                </div>
                <div className={styles.productTiers}>
                  {row.tiers.map((tier) => (
                    <div key={tier.resolution} className={styles.productTier}>
                      <RateField
                        label={tier.resolution}
                        unit="积分"
                        value={draft[tier.resolution] ?? ''}
                        disabled={busy}
                        ariaLabel={`${row.name} ${tier.resolution} 积分`}
                        onChange={(next) =>
                          setDrafts((prev) => {
                            const current = prev[row.code] ?? draft
                            return {
                              ...prev,
                              [row.code]: { ...current, [tier.resolution]: next },
                            }
                          })
                        }
                      />
                      <ProductCost views={tier.costViews} />
                    </div>
                  ))}
                </div>
                <div className={styles.rateFoot}>
                  <Button type="submit" size="sm" disabled={busy || !dirty}>
                    {busy ? '保存中' : '保存'}
                  </Button>
                </div>
              </form>
            )
          })}
        </div>
      )}
    </div>
  )
}
