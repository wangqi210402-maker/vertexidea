import type { EffectgenSwapMode, VertexProductDef } from '@vertexidea/shared'
import { EFFECT_STILL_MAX_INPUT_IMAGES } from '@vertexidea/shared'
import { Grid, Image, Layers, Package, Select, User, cx } from '@vertexidea/ui'
import {
  MediaAttachSlot,
  mediaAttachStyles,
  type MediaRef,
} from '../../../components/media-attach'
import styles from '../imagegen.module.css'
import type { ComposerSlots } from './ComposerShell'
import { EffectAttachControl } from './EffectAttachControl'
import {
  effectAttachHasEffect,
  type EffectAttachSelection,
} from './effect-attach'

const RESOLUTION_OPTIONS = ['1K', '2K', '4K'] as const
const DRAG_GROUP = 'imagegen-replace'

const SWAP_MODE_OPTIONS: { value: EffectgenSwapMode; label: string }[] = [
  { value: 'shoes', label: '换鞋' },
  { value: 'smart', label: '智能替换' },
  { value: 'combo', label: '组合商品替换' },
]

function swapModePlaceholder(mode: EffectgenSwapMode): string {
  if (mode === 'smart') {
    return '选填补充需求。商品图、模特图、服装图、场景图都可选，上传哪一类就替换哪一类。'
  }
  if (mode === 'combo') {
    return '选填补充需求；不填则自动按位置绑定多款鞋。商品图至少两张不同款。'
  }
  return '选填补充需求（如强调鞋面光泽、保留某细节）；不填则自动识图换鞋。'
}

type Props = {
  product: VertexProductDef
  effectSelection: EffectAttachSelection | null
  productAssets: MediaRef[]
  modelAssets: MediaRef[]
  garmentAssets: MediaRef[]
  backgroundAssets: MediaRef[]
  prompt: string
  onPromptChange: (value: string) => void
  resolution: string
  swapMode: EffectgenSwapMode
  pending: boolean
  costHint: string | null
  onPickEffect: () => void
  onPickProduct: () => void
  onPickModel: () => void
  onPickGarment: () => void
  onPickBackground: () => void
  onClearEffect: () => void
  onRemoveProduct: (id: string) => void
  onRemoveModel: (id: string) => void
  onRemoveGarment: (id: string) => void
  onRemoveBackground: (id: string) => void
  onReorderProduct: (from: number, to: number) => void
  onReorderBackground: (from: number, to: number) => void
  onReceiveProduct: (asset: MediaRef, fromSlotId: string) => void
  onReceiveModel: (asset: MediaRef, fromSlotId: string) => void
  onReceiveGarment: (asset: MediaRef, fromSlotId: string) => void
  onReceiveBackground: (asset: MediaRef, fromSlotId: string) => void
  onReceiveEffect: (asset: MediaRef, fromSlotId: string) => void
  onResolutionChange: (value: string) => void
  onSwapModeChange: (value: EffectgenSwapMode) => void
}

/** Slot content for vertex.replace — fills ComposerShell without own outer frame. */
export function effectSwapComposerSlots({
  effectSelection,
  productAssets,
  modelAssets,
  garmentAssets,
  backgroundAssets,
  prompt,
  onPromptChange,
  resolution,
  swapMode,
  pending,
  costHint,
  onPickEffect,
  onPickProduct,
  onPickModel,
  onPickGarment,
  onPickBackground,
  onClearEffect,
  onRemoveProduct,
  onRemoveModel,
  onRemoveGarment,
  onRemoveBackground,
  onReorderProduct,
  onReorderBackground,
  onReceiveProduct,
  onReceiveModel,
  onReceiveGarment,
  onReceiveBackground,
  onReceiveEffect,
  onResolutionChange,
  onSwapModeChange,
}: Props): ComposerSlots {
  const smart = swapMode === 'smart'
  const referenceCount = smart
    ? productAssets.length +
      modelAssets.length +
      garmentAssets.length +
      backgroundAssets.length
    : productAssets.length
  // Per-unit image budget (one effect + refs); set expands to N units at submit.
  const inputCount = (effectAttachHasEffect(effectSelection) ? 1 : 0) + referenceCount
  const overLimit = inputCount > EFFECT_STILL_MAX_INPUT_IMAGES
  const missingRefs = smart
    ? referenceCount < 1
    : productAssets.length < (swapMode === 'combo' ? 2 : 1)
  const canSubmit =
    !pending && effectAttachHasEffect(effectSelection) && !missingRefs && !overLimit

  return {
    attach: (
      <div className={mediaAttachStyles.attachStrip} aria-label="替换素材">
        <EffectAttachControl
          label="效果图"
          icon={Image}
          selection={effectSelection}
          onOpen={onPickEffect}
          onClear={onClearEffect}
          dragGroup={DRAG_GROUP}
          slotId="effect"
          onReceive={onReceiveEffect}
        />
        <span className={mediaAttachStyles.attachSep} aria-hidden />
        <MediaAttachSlot
          label="商品图"
          icon={Package}
          assets={productAssets}
          onOpen={onPickProduct}
          onRemove={onRemoveProduct}
          onReorder={onReorderProduct}
          slotId="product"
          dragGroup={DRAG_GROUP}
          onReceive={onReceiveProduct}
        />
        {smart ? (
          <>
            <MediaAttachSlot
              label="模特图"
              icon={User}
              assets={modelAssets.slice(0, 1)}
              onOpen={onPickModel}
              onRemove={onRemoveModel}
              single
              alignTop
              slotId="model"
              dragGroup={DRAG_GROUP}
              onReceive={onReceiveModel}
            />
            <MediaAttachSlot
              label="服装图"
              icon={Layers}
              assets={garmentAssets.slice(0, 1)}
              onOpen={onPickGarment}
              onRemove={onRemoveGarment}
              single
              slotId="garment"
              dragGroup={DRAG_GROUP}
              onReceive={onReceiveGarment}
            />
            <MediaAttachSlot
              label="场景图"
              icon={Grid}
              assets={backgroundAssets}
              onOpen={onPickBackground}
              onRemove={onRemoveBackground}
              onReorder={onReorderBackground}
              slotId="background"
              dragGroup={DRAG_GROUP}
              onReceive={onReceiveBackground}
            />
          </>
        ) : null}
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
            {EFFECT_STILL_MAX_INPUT_IMAGES} 张，请减少参考图后再试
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
        <div
          className={styles.swapModeGroup}
          role="radiogroup"
          aria-label="换装模式"
        >
          {SWAP_MODE_OPTIONS.map((opt) => {
            const on = swapMode === opt.value
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={on}
                className={cx(styles.chip, on && styles.chipOn)}
                disabled={pending}
                onClick={() => onSwapModeChange(opt.value)}
              >
                {opt.label}
              </button>
            )
          })}
        </div>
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
