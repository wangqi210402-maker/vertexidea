import type { Asset, EffectgenSwapMode, VertexProductDef } from '@vertexidea/shared'
import { EFFECT_STILL_MAX_INPUT_IMAGES } from '@vertexidea/shared'
import { Select, Upload, X, cx } from '@vertexidea/ui'
import styles from '../imagegen.module.css'
import type { ComposerSlots } from './ComposerShell'

const RESOLUTION_OPTIONS = ['1K', '2K', '4K'] as const

const SWAP_MODE_OPTIONS: { value: EffectgenSwapMode; label: string }[] = [
  { value: 'shoes', label: '换鞋' },
  { value: 'smart', label: '智能替换' },
  { value: 'combo', label: '组合商品替换' },
]

function swapModeHint(mode: EffectgenSwapMode): string {
  if (mode === 'smart') {
    return '上传一张效果图与至少一张商品图；衣服、背景也放进商品图槽，由识图区分角色后一并替换。'
  }
  if (mode === 'combo') {
    return '上传一张效果图与至少两张不同款商品鞋图；效果图中多双鞋将按位置分别绑定替换。'
  }
  return '上传一张效果图与至少一张商品图；识图与换鞋在服务端完成，无需手写提示词。'
}

type Props = {
  product: VertexProductDef
  effectAsset: Asset | null
  productAssets: Asset[]
  resolution: string
  swapMode: EffectgenSwapMode
  pending: boolean
  costHint: string | null
  onPickEffect: () => void
  onPickProduct: () => void
  onClearEffect: () => void
  onRemoveProduct: (id: string) => void
  onResolutionChange: (value: string) => void
  onSwapModeChange: (value: EffectgenSwapMode) => void
}

/** Slot content for vertex.replace — fills ComposerShell without own outer frame. */
export function effectSwapComposerSlots({
  product,
  effectAsset,
  productAssets,
  resolution,
  swapMode,
  pending,
  costHint,
  onPickEffect,
  onPickProduct,
  onClearEffect,
  onRemoveProduct,
  onResolutionChange,
  onSwapModeChange,
}: Props): ComposerSlots {
  const { locks } = product
  const inputCount = (effectAsset?.url ? 1 : 0) + productAssets.length
  const overLimit = inputCount > EFFECT_STILL_MAX_INPUT_IMAGES
  const minProducts = swapMode === 'combo' ? 2 : 1
  const missingProducts = productAssets.length < minProducts
  const canSubmit =
    !pending &&
    Boolean(effectAsset?.url) &&
    !missingProducts &&
    !overLimit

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
      <div className={styles.composerBodyHintBlock}>
        <p className={styles.composerBodyHint}>{swapModeHint(swapMode)}</p>
        {overLimit ? (
          <p className={styles.composerInlineError} role="alert">
            参考图合计 {inputCount} 张，超过当前生图模型上限{' '}
            {EFFECT_STILL_MAX_INPUT_IMAGES} 张，请减少商品图后再试
          </p>
        ) : null}
      </div>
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
        <Select
          id="effect-swap-mode"
          className={cx(styles.footSelect, styles.footSelectSwap)}
          value={swapMode}
          onChange={(e) =>
            onSwapModeChange(e.target.value as EffectgenSwapMode)
          }
          aria-label="换装模式"
          placement="top"
        >
          {SWAP_MODE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </Select>
        <div className={styles.footRight}>
          <span className={styles.cost}>{costHint ?? '按次计费'}</span>
          <button type="submit" className={styles.go} disabled={!canSubmit}>
            {pending ? '提交中…' : '开始替换'}
          </button>
        </div>
      </div>
    ),
  }
}
