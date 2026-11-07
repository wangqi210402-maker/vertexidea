import { useCallback, useEffect, useState, type FormEvent, type MouseEvent } from 'react'
import type { Product, ProductStatus } from '@vertexidea/shared'
import {
  Badge,
  Button,
  Check,
  DensityToggle,
  Drawer,
  Eye,
  Field,
  IconButton,
  Input,
  Package,
  Page,
  Plus,
  Refresh,
  SearchField,
  Toolbar,
  cx,
  type DensitySize,
} from '@vertexidea/ui'
import { createProduct, fetchProducts } from '../../api/resources'
import { useApiGuard } from '../../hooks/useApiGuard'
import type { ModulePageProps } from '../../registry'
import styles from './products.module.css'

const STATUS_LABEL: Record<ProductStatus, string> = {
  active: '在库',
  draft: '草稿',
  archived: '归档',
}

const STATUS_TONE: Record<ProductStatus, 'ok' | 'neutral' | 'warn'> = {
  active: 'ok',
  draft: 'neutral',
  archived: 'warn',
}

const COVER_RATIO = [
  styles.coverTall,
  styles.coverSquare,
  styles.coverWide,
  styles.coverPortrait,
  styles.coverTall,
  styles.coverWide,
] as const

function formatWhen(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function ProductsPage(_props: ModulePageProps) {
  const { requireToken, onError } = useApiGuard()
  const [items, setItems] = useState<Product[]>([])
  const [q, setQ] = useState('')
  const [density, setDensity] = useState<DensitySize>('md')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [sku, setSku] = useState('')
  const [pending, setPending] = useState(false)
  const [ok, setOk] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [detail, setDetail] = useState<Product | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const token = requireToken()
      const page = await fetchProducts(token, { q, pageSize: 50 })
      setItems(page.items)
      setError(null)
      setSelectedIds((prev) => {
        if (prev.size === 0) return prev
        const next = new Set<string>()
        for (const item of page.items) {
          if (prev.has(item.id)) next.add(item.id)
        }
        return next
      })
      setDetail((cur) => (cur ? (page.items.find((p) => p.id === cur.id) ?? cur) : null))
    } catch (err) {
      setError(onError(err))
    } finally {
      setLoading(false)
    }
  }, [requireToken, onError, q])

  useEffect(() => {
    void load()
  }, [load])

  const toggleSelect = (id: string, e: MouseEvent) => {
    e.stopPropagation()
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const clearSelection = () => setSelectedIds(new Set())

  const onCreate = async (e: FormEvent) => {
    e.preventDefault()
    setPending(true)
    setOk(null)
    try {
      const token = requireToken()
      const product = await createProduct(
        token,
        { name: name.trim(), sku: sku.trim() || null, tags: [] },
        crypto.randomUUID(),
      )
      setName('')
      setSku('')
      setOk(`已创建 ${product.name}`)
      setCreateOpen(false)
      setDetail(product)
      await load()
    } catch (err) {
      setError(onError(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <Page
      title="商品库"
      description="沉浸式封面瀑布流 · 悬停操作"
      data-nav-enter="fade-up"
      data-nav-exit="fade"
      actions={
        <div className={styles.toolbarMeta}>
          <IconButton icon={Refresh} aria-label="刷新" onClick={() => void load()} />
          <Button
            variant="primary"
            leadingIcon={<Plus size={14} />}
            onClick={() => setCreateOpen(true)}
          >
            新建商品
          </Button>
        </div>
      }
    >
      <div className={styles.scope} data-size={density}>
        <Toolbar
          start={
            <SearchField
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="搜索商品名 / SKU"
              aria-label="搜索商品"
              onClear={() => setQ('')}
            />
          }
          end={
            <div className={styles.toolbarMeta}>
              <span className={styles.hint}>
                {selectedIds.size > 0
                  ? `已选 ${selectedIds.size}`
                  : `共 ${items.length} 项`}
              </span>
              {selectedIds.size > 0 ? (
                <Button variant="ghost" onClick={clearSelection}>
                  清除选择
                </Button>
              ) : null}
              <DensityToggle value={density} onChange={setDensity} />
              <Badge tone="neutral">{items.length}</Badge>
            </div>
          }
        />

        {error ? <p className={cx(styles.flash, styles.flashError)}>{error}</p> : null}
        {ok ? <p className={cx(styles.flash, styles.flashOk)}>{ok}</p> : null}

        {loading ? (
          <p className={styles.state}>加载商品列表…</p>
        ) : items.length === 0 ? (
          <div className={styles.empty}>
            <div className={styles.emptyIcon}>
              <Package size={18} />
            </div>
            <p className={styles.emptyTitle}>暂无商品</p>
            <p>创建后可在复刻向导与生图中选用。</p>
            <div className={styles.emptyActions}>
              <Button variant="primary" onClick={() => setCreateOpen(true)}>
                新建商品
              </Button>
            </div>
          </div>
        ) : (
          <div className={styles.waterfall}>
            {items.map((p, i) => {
              const picked = selectedIds.has(p.id)
              const focused = detail?.id === p.id
              const ratio = COVER_RATIO[i % COVER_RATIO.length]
              return (
                <article
                  key={p.id}
                  className={cx(
                    styles.card,
                    picked && styles.cardOn,
                    focused && styles.cardFocus,
                  )}
                  style={{ animationDelay: `${Math.min(i, 12) * 24}ms` }}
                >
                  <div className={styles.actions}>
                    <button
                      type="button"
                      className={cx(styles.actionBtn, picked && styles.actionOn)}
                      aria-pressed={picked}
                      aria-label={picked ? '取消选择' : '选择商品'}
                      onClick={(e) => toggleSelect(p.id, e)}
                    >
                      <Check size={13} />
                    </button>
                    <div className={styles.actionEnd}>
                      <button
                        type="button"
                        className={styles.actionBtn}
                        aria-label="查看详情"
                        onClick={(e) => {
                          e.stopPropagation()
                          setDetail(p)
                        }}
                      >
                        <Eye size={13} />
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    className={styles.cardHit}
                    onClick={() => setDetail(p)}
                  >
                    <div className={cx(styles.cover, ratio)}>
                      {p.coverUrl ? (
                        <img
                          src={p.coverUrl}
                          alt=""
                          onError={(e) => {
                            e.currentTarget.style.display = 'none'
                          }}
                        />
                      ) : (
                        <div className={styles.coverFallback}>
                          <Package size={22} />
                          <span>无封面</span>
                        </div>
                      )}
                      <div className={styles.scrim}>
                        <strong className={styles.scrimName}>{p.name}</strong>
                        <span className={styles.scrimMeta}>{p.sku || p.id}</span>
                      </div>
                    </div>
                  </button>
                </article>
              )
            })}
          </div>
        )}
      </div>

      <Drawer
        open={createOpen}
        title="新建商品"
        description="写入 mock 商品库，带 Idempotency-Key"
        onClose={() => setCreateOpen(false)}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              取消
            </Button>
            <Button
              variant="primary"
              disabled={pending || !name.trim()}
              onClick={() => {
                const form = document.getElementById('prd-create-form') as HTMLFormElement | null
                form?.requestSubmit()
              }}
            >
              {pending ? '创建中…' : '创建'}
            </Button>
          </>
        }
      >
        <form id="prd-create-form" className={styles.formGrid} onSubmit={(e) => void onCreate(e)}>
          <Field label="名称" htmlFor="prd-name">
            <Input
              id="prd-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </Field>
          <Field label="SKU" htmlFor="prd-sku">
            <Input id="prd-sku" value={sku} onChange={(e) => setSku(e.target.value)} />
          </Field>
        </form>
      </Drawer>

      <Drawer
        open={detail != null}
        title={detail?.name ?? '商品详情'}
        description={detail?.sku || detail?.id}
        onClose={() => setDetail(null)}
        footer={
          <>
            {detail ? (
              <Button
                variant="ghost"
                onClick={() => {
                  setSelectedIds((prev) => {
                    const next = new Set(prev)
                    if (next.has(detail.id)) next.delete(detail.id)
                    else next.add(detail.id)
                    return next
                  })
                }}
              >
                {selectedIds.has(detail.id) ? '取消选择' : '加入选择'}
              </Button>
            ) : null}
            <Button variant="ghost" onClick={() => setDetail(null)}>
              关闭
            </Button>
          </>
        }
      >
        {detail ? (
          <div className={styles.detail}>
            <div className={styles.detailCover}>
              {detail.coverUrl ? (
                <img src={detail.coverUrl} alt="" />
              ) : (
                <div className={styles.coverFallback}>
                  <Package size={28} />
                  <span>无封面</span>
                </div>
              )}
            </div>
            <div className={styles.detailRows}>
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>状态</span>
                <span className={styles.detailValue}>
                  <Badge tone={STATUS_TONE[detail.status]}>{STATUS_LABEL[detail.status]}</Badge>
                </span>
              </div>
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>SKU</span>
                <span className={cx(styles.detailValue, styles.mono)}>{detail.sku || '—'}</span>
              </div>
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>ID</span>
                <span className={cx(styles.detailValue, styles.mono)}>{detail.id}</span>
              </div>
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>标签</span>
                <span className={styles.detailValue}>
                  {detail.tags.length ? (
                    <span className={styles.tags}>
                      {detail.tags.map((t) => (
                        <span key={t} className={styles.tag}>
                          {t}
                        </span>
                      ))}
                    </span>
                  ) : (
                    '—'
                  )}
                </span>
              </div>
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>封面资源</span>
                <span className={cx(styles.detailValue, styles.mono)}>
                  {detail.coverAssetId || '—'}
                </span>
              </div>
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>更新时间</span>
                <span className={cx(styles.detailValue, styles.mono)}>
                  {formatWhen(detail.updatedAt)}
                </span>
              </div>
              <div className={styles.detailRow}>
                <span className={styles.detailLabel}>创建时间</span>
                <span className={cx(styles.detailValue, styles.mono)}>
                  {formatWhen(detail.createdAt)}
                </span>
              </div>
            </div>
          </div>
        ) : null}
      </Drawer>
    </Page>
  )
}
