import { useCallback, useEffect, useState } from 'react'
import {
  VERTEX_PRODUCT_CATEGORY_LABEL,
  VertexProductCategory,
  type AdminProductPrice,
} from '@vertexidea/shared'
import { Button, IconButton, Input, Refresh } from '@vertexidea/ui'
import {
  fetchAdminProductPrices,
  putAdminProductPrice,
} from '../../api/admin-products'
import { useApiGuard } from '../../hooks/useApiGuard'
import styles from '../channels/shared/channels.module.css'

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
  const [drafts, setDrafts] = useState<Record<string, string>>({})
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
      Object.fromEntries(page.items.map((r) => [r.code, String(r.points)])),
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
      const raw = drafts[code]
      const points = Number(raw)
      if (!Number.isInteger(points) || points < 0) {
        setError('积分须为非负整数')
        return
      }
      setSaving(code)
      try {
        const token = requireToken()
        await putAdminProductPrice(
          token,
          code,
          { points },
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
          { points: row.points, enabled: !row.enabled },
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
          ：产品按次计费（与渠道上游模型价独立）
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
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>产品</th>
                <th>代码</th>
                <th>按次积分</th>
                <th>状态</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.code}>
                  <td>{row.name}</td>
                  <td>
                    <code>{row.code}</code>
                  </td>
                  <td>
                    <Input
                      className={styles.priceInput}
                      inputMode="numeric"
                      value={drafts[row.code] ?? String(row.points)}
                      disabled={saving === row.code}
                      onChange={(e) =>
                        setDrafts((d) => ({
                          ...d,
                          [row.code]: e.target.value,
                        }))
                      }
                      aria-label={`${row.name} 按次积分`}
                    />
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      checked={row.enabled}
                      disabled={saving === row.code}
                      onChange={() => void toggle(row)}
                      aria-label={`${row.name} 启用`}
                    />
                  </td>
                  <td>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={saving === row.code}
                      onClick={() => void save(row.code)}
                    >
                      改价
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
