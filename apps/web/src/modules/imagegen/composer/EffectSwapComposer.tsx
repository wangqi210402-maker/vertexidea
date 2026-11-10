import type { EffectgenSwapMode, VertexProductDef } from '@vertexidea/shared'
import { EFFECT_STILL_MAX_INPUT_IMAGES } from '@vertexidea/shared'
import { Select, Upload, cx } from '@vertexidea/ui'
import {
  MediaAttachSlot,
  mediaAttachStyles,
  type MediaRef,
} from '../../../components/media-attach'
import styles from '../imagegen.module.css'
import type { ComposerSlots } from './ComposerShell'

const RESOLUTION_OPTIONS = ['1K', '2K', '4K'] as const

const SWAP_MODE_OPTIONS: { value: EffectgenSwapMode; label: string }[] = [
  { value: 'shoes', label: '换鞋' },
  { value: 'smart', label: '智能替换' },
  { value: 'combo', label: '组合商品替换' },
]

function swapModePlaceholder(mode: EffectgenSwapMode): string {
  if (mode === 'smart') {
    return '选填补充需求（如强调材质、保留衣物细节）；不填则自动识图并替换鞋/衣服/背景。商品图可多张，衣服与背景也放进商品图槽。'
  }
  if (mode === 'combo') {
    return '选填补充需求；不填则自动按位置绑定多款鞋。商品图至少两张不同款。'
  }
  return '选填补充需求（如强调鞋面光泽、保留某细节）；不填则自动识图换鞋。'
}

type Props = {
  product: VertexProductDef
  effectAsset: MediaRef | null
  productAssets: MediaRef[]
  prompt: string
  onPromptChange: (value: string) => void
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
  prompt,
  onPromptChange,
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

  const productMax = Math.max(1, EFFECT_STILL_MAX_INPUT_IMAGES - 1)

  return {
    attach: (
      <div className={mediaAttachStyles.attachStrip} aria-label="替换素材">
        <MediaAttachSlot
          label="图1"
          icon={Upload}
          assets={effectAsset ? [effectAsset] : []}
          onOpen={onPickEffect}
          onRemove={() => onClearEffect()}
          single
          indexOffset={1}
        />
        <span className={mediaAttachStyles.attachSep} aria-hidden />
        <MediaAttachSlot
          label="商品图"
          icon={Upload}
          assets={productAssets}
          onOpen={onPickProduct}
          onRemove={onRemoveProduct}
          max={productMax}
          indexOffset={2}
        />
      </div>
    ),
    body: (
      <div className={styles.composerBodyHintBlock}>
        <textarea
          className={styles.prompt}
          data-prompt
          value={prompt}
          onChange={(e) => onPromptChange(e.target.value)}
          placeholder={swapModePlaceholder(swapMode)}
          aria-label="替换补充需求（选填）"
        />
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
