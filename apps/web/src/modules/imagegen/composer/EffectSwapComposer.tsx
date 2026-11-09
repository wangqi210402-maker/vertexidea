import type { Asset, VertexProductDef } from '@vertexidea/shared'
import { Select, Upload, X, cx } from '@vertexidea/ui'
import styles from '../imagegen.module.css'
import type { ComposerSlots } from './ComposerShell'

const RESOLUTION_OPTIONS = ['1K', '2K', '4K'] as const

type Props = {
  product: VertexProductDef
  effectAsset: Asset | null
  productAssets: Asset[]
  resolution: string
  pending: boolean
  costHint: string | null
  onPickEffect: () => void
  onPickProduct: () => void
  onClearEffect: () => void
  onRemoveProduct: (id: string) => void
  onResolutionChange: (value: string) => void
}

/** Slot content for vertex.replace — fills ComposerShell without own outer frame. */
export function effectSwapComposerSlots({
  product,
  effectAsset,
  productAssets,
  resolution,
  pending,
  costHint,
  onPickEffect,
  onPickProduct,
  onClearEffect,
  onRemoveProduct,
  onResolutionChange,
}: Props): ComposerSlots {
  const { locks } = product

  return {
    attach: (
      <div className={styles.attachStrip} aria-label="替换素材">
        <button
          type="button"
          className={cx(styles.attach, effectAsset && styles.attachHas)}
          onClick={onPickEffect}
          aria-label="选择效果图"
        >
          {effectAsset?.url ? (
            <>
              <img src={effectAsset.url} alt="" />
              <span
                className={styles.attachClear}
                role="button"
                tabIndex={0}
                aria-label="清除效果图"
                onClick={(e) => {
                  e.stopPropagation()
                  onClearEffect()
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    e.stopPropagation()
                    onClearEffect()
                  }
                }}
              >
                <X size={12} />
              </span>
            </>
          ) : (
            <span className={styles.attachMeta}>
              <Upload size={14} />
              <span>效果图</span>
            </span>
          )}
        </button>

        {productAssets.map((a) => (
          <button
            key={a.id}
            type="button"
            className={cx(styles.attach, styles.attachHas)}
            onClick={onPickProduct}
            aria-label={`商品图 ${a.name}`}
          >
            {a.url ? <img src={a.url} alt="" /> : null}
            <span
              className={styles.attachClear}
              role="button"
              tabIndex={0}
              aria-label="移除商品图"
              onClick={(e) => {
                e.stopPropagation()
                onRemoveProduct(a.id)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  e.stopPropagation()
                  onRemoveProduct(a.id)
                }
              }}
            >
              <X size={12} />
            </span>
          </button>
        ))}

        <button
          type="button"
          className={styles.attach}
          onClick={onPickProduct}
          aria-label="添加商品图"
        >
          <span className={styles.attachMeta}>
            <Upload size={14} />
            <span>商品图</span>
          </span>
        </button>
      </div>
    ),
    body: (
      <p className={styles.composerBodyHint}>
        上传一张效果图与至少一张商品图；识图与换鞋在服务端完成，无需手写提示词。
      </p>
    ),
    foot: (
      <div
        className={styles.composerFoot}
        role="group"
        aria-label="顶点替换参数"
      >
        <span className={styles.chip} aria-label="产品">
          {product.displayName}
        </span>
        <span className={styles.chip} aria-label="画幅">
          {locks.ratioLocked ? '自动' : locks.ratio}
        </span>
        <Select
          id="effect-swap-resolution"
          className={styles.footSelect}
          value={resolution}
          onChange={(e) => onResolutionChange(e.target.value)}
          aria-label="分辨率"
          placement="top"
        >
          {RESOLUTION_OPTIONS.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </Select>
        <span className={styles.chip} aria-label="张数">
          {locks.count} 张
        </span>
        <div className={styles.footRight}>
          <span className={styles.cost}>{costHint ?? '按次计费'}</span>
          <button
            type="submit"
            className={styles.go}
            disabled={
              pending || !effectAsset?.url || productAssets.length === 0
            }
          >
            {pending ? '提交中…' : '开始替换'}
          </button>
        </div>
      </div>
    ),
  }
}
