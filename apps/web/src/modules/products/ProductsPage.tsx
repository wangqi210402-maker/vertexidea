import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  displayCompactThumbUrl,
  type Product,
  type ProductDetail,
} from '@vertexidea/shared'
import {
  Button,
  Check,
  DensityToggle,
  Download,
  Eye,
  IconButton,
  Page,
  Package,
  Plus,
  Refresh,
  SearchField,
  Select,
  Toolbar,
  Trash,
  cx,
  type DensitySize,
} from '@vertexidea/ui'
import {
  deleteProducts,
  fetchProductCategories,
  fetchProductDetail,
  fetchProducts,
} from '../../api/resources'
import { SignedMediaImg } from '../../components/SignedMediaImg'
import {
  productPageColumnsForDensity,
  VirtualThumbGrid,
} from '../../components/virtual-thumb-grid'
import { useApiGuard } from '../../hooks/useApiGuard'
import { formatDateTimeShort } from '../../lib/datetime'
import type { ModulePageProps } from '../../registry'
import { ProductAssetsDialog } from './ProductAssetsDialog'
import { UploadProductDialog } from './UploadProductDialog'
import { useExportDownload } from './transfer/download-progress'
import styles from './products.module.css'

type ViewMode = 'detail' | 'grid'

export default function ProductsPage(_props: ModulePageProps) {
  const { token, requireToken, onError } = useApiGuard()
  const { runZipDownload } = useExportDownload()
  const [items, setItems] = useState<Product[]>([])
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('all')
  const [density, setDensity] = useState<DensitySize>('md')
  const [view, setView] = useState<ViewMode>('detail')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [viewProductId, setViewProductId] = useState<string | null>(null)
  const [brands, setBrands] = useState<string[]>([])

  const loadCategories = useCallback(async () => {
    if (!token) {
      setBrands([])
      return
    }
    try {
      const data = await fetchProductCategories(token)
      setBrands(data.items.map((c) => c.name).sort((a, b) => a.localeCompare(b, 'zh-CN')))
    } catch (err) {
      // Filter can still work from product rows if categories API fails.
      onError(err)
    }
  }, [token, onError])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      // Tenant product library — guest empty (A12); no LoginGate on passive load.
      if (!token) {
        setItems([])
        setSelectedIds(new Set())
        setError(null)
        return
      }
      const page = await fetchProducts(token, {
        q: q || undefined,
        category: category === 'all' ? undefined : category,
        pageSize: 100,
      })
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
    } catch (err) {
      setError(onError(err))
    } finally {
      setLoading(false)
    }
  }, [token, onError, q, category])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    void loadCategories()
  }, [loadCategories])

  const categories = useMemo(() => {
    const set = new Set(brands)
    for (const item of items) {
      if (item.category?.trim()) set.add(item.category)
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'zh-CN'))
  }, [brands, items])

  const viewPreview =
    items.find((p) => p.id === viewProductId) ?? null

  const handleAssetsOpenChange = useCallback((nextOpen: boolean) => {
    if (!nextOpen) setViewProductId(null)
  }, [])

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function clearSelection() {
    setSelectedIds(new Set())
  }

  function handleCreated(product: ProductDetail) {
    setItems((prev) => {
      if (prev.some((p) => p.id === product.id)) {
        return prev.map((p) => (p.id === product.id ? product : p))
      }
      return [product, ...prev]
    })
    if (product.category) {
      setBrands((prev) =>
        prev.includes(product.category)
          ? prev
          : [...prev, product.category].sort((a, b) =>
              a.localeCompare(b, 'zh-CN'),
            ),
      )
    }
    setOk(`已入库 ${product.name}`)
    setCategory('all')
  }

  function handleAssetsChanged(product: ProductDetail) {
    setItems((prev) =>
      prev.map((p) => (p.id === product.id ? { ...p, ...product } : p)),
    )
  }

  async function handleDelete(ids: string[]) {
    if (ids.length === 0) return
    const label =
      ids.length === 1
        ? `「${items.find((p) => p.id === ids[0])?.name ?? ids[0]}」`
        : `选中的 ${ids.length} 个商品`
    if (!window.confirm(`确定删除${label}？`)) return
    try {
      const authToken = requireToken()
      const result = await deleteProducts(
        authToken,
        { ids },
        crypto.randomUUID(),
      )
      const gone = new Set(result.deleted)
      setItems((prev) => prev.filter((p) => !gone.has(p.id)))
      setSelectedIds((prev) => {
        const next = new Set(prev)
        for (const id of gone) next.delete(id)
        return next
      })
      if (viewProductId && gone.has(viewProductId)) setViewProductId(null)
      setOk(`已删除 ${result.deleted.length} 项`)
      setError(null)
    } catch (err) {
      setError(onError(err))
    }
  }

  async function downloadProducts(targets: Product[]) {
    if (targets.length === 0) return
    try {
      const authToken = requireToken()
      const exportItems: {
        objectKey: string
        filename: string
        folder?: string | null
      }[] = []

      for (const product of targets) {
        const full = await fetchProductDetail(authToken, product.id)
        const folder = `${full.category || '未分类'}/${full.sku || full.name}`
        if (full.assets.length > 0) {
          for (const asset of full.assets) {
            if (!asset.objectKey) continue
            exportItems.push({
              objectKey: asset.objectKey,
              filename: `${asset.label || '素材'}.jpg`,
              folder,
            })
          }
        } else if (full.coverObjectKey) {
          exportItems.push({
            objectKey: full.coverObjectKey,
            filename: `${full.sku || full.name}.jpg`,
            folder,
          })
        }
      }

      if (exportItems.length === 0) {
        setError('所选商品没有可下载的素材')
        return
      }

      await runZipDownload({
        token: authToken,
        items: exportItems,
        zipFilename:
          targets.length === 1
            ? `${targets[0]!.sku || targets[0]!.name}.zip`
            : `商品库-${targets.length}件.zip`,
        forceZip: true,
      })
      setOk(`已开始下载 ${exportItems.length} 张`)
      setError(null)
    } catch (err) {
      setError(onError(err))
    }
  }

  const selectedItems = items.filter((p) => selectedIds.has(p.id))
  const gridColumns = productPageColumnsForDensity(density)

  return (
    <Page
      title="商品库"
      description="品牌文件夹上传 · 多图素材 · 浮动进度"
      data-nav-enter="fade-up"
      data-nav-exit="fade"
      actions={
        <div className={styles.toolbarMeta}>
          <IconButton icon={Refresh} aria-label="刷新" onClick={() => void load()} />
          <Button
            variant="primary"
            leadingIcon={<Plus size={14} />}
            onClick={() => setUploadOpen(true)}
          >
            上传商品
          </Button>
        </div>
      }
    >
      <div className={styles.scope} data-size={density}>
        <Toolbar
          variant="rail"
          start={
            <div className={styles.filterRow}>
              <SearchField
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="搜索名称 / 货号 / 品牌"
                aria-label="搜索商品"
                onClear={() => setQ('')}
              />
              <Select
                aria-label="品牌筛选"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="all">全部品牌</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>
          }
          end={
            <div className={styles.toolbarMeta}>
              <span className={styles.hint}>
                {selectedIds.size > 0
                  ? `已选 ${selectedIds.size}`
                  : `共 ${items.length} 项`}
              </span>
              {selectedIds.size > 0 ? (
                <>
                  <IconButton
                    icon={Download}
                    aria-label="下载所选"
                    onClick={() => void downloadProducts(selectedItems)}
                  />
                  <IconButton
                    icon={Trash}
                    aria-label="删除所选"
                    onClick={() => void handleDelete([...selectedIds])}
                  />
                  <Button variant="ghost" onClick={clearSelection}>
                    清除选择
                  </Button>
                </>
              ) : null}
              <div className={styles.viewToggle} role="group" aria-label="查看方式">
                <button
                  type="button"
                  className={cx(styles.viewBtn, view === 'grid' && styles.viewOn)}
                  aria-pressed={view === 'grid'}
                  onClick={() => setView('grid')}
                >
                  图
                </button>
                <button
                  type="button"
                  className={cx(styles.viewBtn, view === 'detail' && styles.viewOn)}
                  aria-pressed={view === 'detail'}
                  onClick={() => setView('detail')}
                >
                  详
                </button>
              </div>
              <DensityToggle
                value={density === 'detail' ? 'md' : density}
                onChange={setDensity}
                sizes={['lg', 'md', 'sm']}
              />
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
            <p>上传后可在复刻向导与生图中选用。</p>
            <div className={styles.emptyActions}>
              <Button variant="primary" onClick={() => setUploadOpen(true)}>
                上传商品
              </Button>
            </div>
          </div>
        ) : view === 'detail' ? (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th className={styles.thCheck}>
                    <input
                      type="checkbox"
                      checked={
                        items.length > 0 &&
                        items.every((p) => selectedIds.has(p.id))
                      }
                      onChange={() => {
                        if (items.every((p) => selectedIds.has(p.id))) {
                          clearSelection()
                        } else {
                          setSelectedIds(new Set(items.map((p) => p.id)))
                        }
                      }}
                      aria-label="全选"
                    />
                  </th>
                  <th>商品</th>
                  <th>货号</th>
                  <th>品牌</th>
                  <th>素材</th>
                  <th>更新</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {items.map((p) => {
                  const picked = selectedIds.has(p.id)
                  return (
                    <tr key={p.id} className={cx(picked && styles.rowOn)}>
                      <td>
                        <input
                          type="checkbox"
                          checked={picked}
                          onChange={() => toggleSelect(p.id)}
                          aria-label={`选择 ${p.name}`}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className={styles.nameCell}
                          onClick={() => setViewProductId(p.id)}
                        >
                          <span className={styles.miniThumb}>
                            <SignedMediaImg
                              objectKey={
                                p.coverThumbObjectKey || p.coverObjectKey
                              }
                              src={displayCompactThumbUrl({ coverUrl: p.coverUrl })}
                              alt=""
                              fallback={<Package size={14} />}
                            />
                          </span>
                          {p.name}
                        </button>
                      </td>
                      <td className={styles.mono}>{p.sku || '—'}</td>
                      <td>{p.category || '—'}</td>
                      <td className={styles.mono}>{p.assetCount ?? 0}</td>
                      <td className={styles.metaCell}>
                        {formatDateTimeShort(p.updatedAt)}
                      </td>
                      <td>
                        <div className={styles.rowActs}>
                          <IconButton
                            icon={Eye}
                            aria-label="查看"
                            onClick={() => setViewProductId(p.id)}
                          />
                          <IconButton
                            icon={Download}
                            aria-label="下载"
                            onClick={() => void downloadProducts([p])}
                          />
                          <IconButton
                            icon={Trash}
                            aria-label="删除"
                            onClick={() => void handleDelete([p.id])}
                          />
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className={styles.gridHost} data-density={density}>
            <VirtualThumbGrid
              items={items}
              getKey={(p) => p.id}
              columns={gridColumns}
              gap={density === 'sm' ? 8 : density === 'lg' ? 12 : 10}
              className={styles.virtualGrid}
              renderItem={(p, meta) => {
                const picked = selectedIds.has(p.id)
                const focused = viewProductId === p.id
                return (
                  <article
                    className={cx(
                      styles.card,
                      styles.cardVirtual,
                      picked && styles.cardOn,
                      focused && styles.cardFocus,
                    )}
                  >
                    <div className={styles.actions}>
                      <button
                        type="button"
                        className={cx(
                          styles.actionBtn,
                          picked && styles.actionOn,
                        )}
                        aria-pressed={picked}
                        aria-label={picked ? '取消选择' : '选择商品'}
                        onClick={() => toggleSelect(p.id)}
                      >
                        <Check size={13} />
                      </button>
                      <div className={styles.actionEnd}>
                        <button
                          type="button"
                          className={styles.actionBtn}
                          aria-label="下载"
                          onClick={() => void downloadProducts([p])}
                        >
                          <Download size={13} />
                        </button>
                        <button
                          type="button"
                          className={styles.actionBtn}
                          aria-label="查看详情"
                          onClick={() => setViewProductId(p.id)}
                        >
                          <Eye size={13} />
                        </button>
                        <button
                          type="button"
                          className={styles.actionBtn}
                          aria-label="删除"
                          onClick={() => void handleDelete([p.id])}
                        >
                          <Trash size={13} />
                        </button>
                      </div>
                    </div>
                    <button
                      type="button"
                      className={styles.cardHit}
                      onClick={() => setViewProductId(p.id)}
                    >
                      <div className={cx(styles.cover, styles.coverSquare)}>
                        <SignedMediaImg
                          objectKey={
                            p.coverThumbObjectKey || p.coverObjectKey
                          }
                          src={displayCompactThumbUrl({ coverUrl: p.coverUrl })}
                          alt=""
                          sizes={meta.sizes}
                          // Native fetch priority — shore MockImage / object-image-cache analogue.
                          fetchPriority={meta.fetchPriority}
                          loading={
                            meta.fetchPriority === 'high' ? 'eager' : 'lazy'
                          }
                          decoding="async"
                          fallback={
                            <div className={styles.coverFallback}>
                              <Package size={22} />
                              <span>无封面</span>
                            </div>
                          }
                        />
                        <div className={styles.scrim}>
                          <strong className={styles.scrimName}>{p.name}</strong>
                          <span className={styles.scrimMeta}>
                            {p.category || '未分类'} · {p.sku || p.id}
                            {typeof p.assetCount === 'number'
                              ? ` · ${p.assetCount} 张`
                              : ''}
                          </span>
                        </div>
                      </div>
                    </button>
                  </article>
                )
              }}
            />
          </div>
        )}
      </div>

      <UploadProductDialog
        open={uploadOpen}
        token={token ?? ''}
        onOpenChange={setUploadOpen}
        onCreated={handleCreated}
        onBrandAdded={(brand) => {
          setBrands((prev) =>
            prev.includes(brand)
              ? prev
              : [...prev, brand].sort((a, b) => a.localeCompare(b, 'zh-CN')),
          )
          void loadCategories()
        }}
      />

      <ProductAssetsDialog
        open={viewProductId != null}
        token={token ?? ''}
        productId={viewProductId}
        preview={viewPreview}
        onOpenChange={handleAssetsOpenChange}
        onChanged={handleAssetsChanged}
        onDownload={(product) => void downloadProducts([product])}
        onError={setError}
      />
    </Page>
  )
}
