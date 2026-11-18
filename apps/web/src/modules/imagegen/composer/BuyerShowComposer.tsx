import {
  BUYER_SHOW_ASPECT_RATIOS,
  BUYER_SHOW_COUNT_MAX,
  BUYER_SHOW_COUNT_MIN,
  BUYER_SHOW_COUNT_PRESETS,
  EFFECT_STILL_MAX_INPUT_IMAGES,
  buyerShowAspectLabel,
  type BuyerShowResolution,
} from '@vertexidea/shared'
import { Grid, Input, Layers, Package, Select, User, cx } from '@vertexidea/ui'
import {
  MediaAttachSlot,
  mediaAttachStyles,
  type MediaRef,
} from '../../../components/media-attach'
import styles from '../imagegen.module.css'
import type { ComposerSlots } from './ComposerShell'

const RESOLUTION_OPTIONS: BuyerShowResolution[] = ['1K', '2K', '4K']

export type BuyerShowCountChoice = number | 'custom'

/** Empty custom text is not a count. Presets are already inside 1–8. */
export function resolveBuyerShowCount(
  choice: BuyerShowCountChoice,
  custom: string,
): number | null {
  if (choice !== 'custom') {
    return Number.isInteger(choice) &&
      choice >= BUYER_SHOW_COUNT_MIN &&
      choice <= BUYER_SHOW_COUNT_MAX
      ? choice
      : null
  }
  const trimmed = custom.trim()
  if (!trimmed) return null
  const value = Number(trimmed)
  if (
    !Number.isInteger(value) ||
    value < BUYER_SHOW_COUNT_MIN ||
    value > BUYER_SHOW_COUNT_MAX
  ) {
    return null
  }
  return value
}

type Props = {
  productAssets: MediaRef[]
  model: MediaRef | null
  garment: MediaRef | null
  background: MediaRef | null
  prompt: string
  onPromptChange: (value: string) => void
  aspectRatio: string
  onAspectChange: (value: string) => void
  countChoice: BuyerShowCountChoice
  onCountChoice: (value: BuyerShowCountChoice) => void
  customCount: string
  onCustomCount: (value: string) => void
  resolution: BuyerShowResolution
  onResolutionChange: (value: BuyerShowResolution) => void
  pending: boolean
  costHint: string | null
  onPickProduct: () => void
  onPickModel: () => void
  onPickGarment: () => void
  onPickBackground: () => void
  onRemoveProduct: (id: string) => void
  onClearModel: () => void
  onClearGarment: () => void
  onClearBackground: () => void
}

/** Buyer-show stills: product required, model / garment / scene optional. */
export function buyerShowComposerSlots({
  productAssets,
  model,
  garment,
  background,
  prompt,
  onPromptChange,
  aspectRatio,
  onAspectChange,
  countChoice,
  onCountChoice,
  customCount,
  onCustomCount,
  resolution,
  onResolutionChange,
  pending,
  costHint,
  onPickProduct,
  onPickModel,
  onPickGarment,
  onPickBackground,
  onRemoveProduct,
  onClearModel,
  onClearGarment,
  onClearBackground,
}: Props): ComposerSlots {
  const reserved = (model ? 1 : 0) + (garment ? 1 : 0) + (background ? 1 : 0)
  const inputCount = productAssets.length + reserved
  const overLimit = inputCount > EFFECT_STILL_MAX_INPUT_IMAGES
  const productMax = Math.max(1, EFFECT_STILL_MAX_INPUT_IMAGES - reserved)
  const count = resolveBuyerShowCount(countChoice, customCount)
  const canSubmit =
    !pending && productAssets.length > 0 && count != null && !overLimit

  return {
    attach: (
      <div className={mediaAttachStyles.attachStrip} aria-label="买家秀素材">
        <MediaAttachSlot
          label="商品图"
          icon={Package}
          assets={productAssets}
          onOpen={onPickProduct}
          onRemove={onRemoveProduct}
          max={productMax}
        />
        <span className={mediaAttachStyles.attachSep} aria-hidden />
        <MediaAttachSlot
          label="模特"
          icon={User}
          assets={model ? [model] : []}
          onOpen={onPickModel}
          onRemove={onClearModel}
          single
        />
        <MediaAttachSlot
          label="服装"
          icon={Layers}
          assets={garment ? [garment] : []}
          onOpen={onPickGarment}
          onRemove={onClearGarment}
          single
        />
        <MediaAttachSlot
          label="场景"
          icon={Grid}
          assets={background ? [background] : []}
          onOpen={onPickBackground}
          onRemove={onClearBackground}
          single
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
          placeholder="选填。写出想要的买家秀，例如冬天通勤、不要露正脸、在咖啡馆。提交后系统按张数写成互不相同的提示词。"
          aria-label="买家秀说明（选填）"
        />
        {overLimit ? (
          <p className={styles.composerInlineError} role="alert">
            参考图合计 {inputCount} 张，超过当前生图模型上限{' '}
            {EFFECT_STILL_MAX_INPUT_IMAGES} 张，请减少后再试
          </p>
        ) : null}
      </div>
    ),
    foot: (
      <div className={styles.composerFoot} role="group" aria-label="买家秀参数">
        <Select
          id="buyer-show-aspect"
          className={styles.footSelect}
          value={aspectRatio}
          onChange={(e) => onAspectChange(e.target.value)}
          aria-label="画幅"
          placement="top"
        >
          {BUYER_SHOW_ASPECT_RATIOS.map((item) => (
            <option key={item} value={item}>
              {buyerShowAspectLabel(item)}
            </option>
          ))}
        </Select>
        <div className={styles.swapModeGroup} role="radiogroup" aria-label="张数">
          {BUYER_SHOW_COUNT_PRESETS.map((item) => {
            const on = countChoice === item
            return (
              <button
                key={item}
                type="button"
                role="radio"
                aria-checked={on}
                className={cx(styles.chip, on && styles.chipOn)}
                disabled={pending}
                onClick={() => onCountChoice(item)}
              >
                {item} 张
              </button>
            )
          })}
          <button
            type="button"
            role="radio"
            aria-checked={countChoice === 'custom'}
            className={cx(styles.chip, countChoice === 'custom' && styles.chipOn)}
            disabled={pending}
            onClick={() => onCountChoice('custom')}
          >
            自定义
          </button>
          {countChoice === 'custom' ? (
            <span className={styles.countField}>
              <Input
                value={customCount}
                inputMode="numeric"
                aria-label="自定义张数"
                disabled={pending}
                placeholder="1–8"
                onChange={(e) => onCustomCount(e.target.value.replace(/[^\d]/g, ''))}
              />
            </span>
          ) : null}
        </div>
        <Select
          id="buyer-show-resolution"
          className={styles.footSelect}
          value={resolution}
          onChange={(e) =>
            onResolutionChange(e.target.value as BuyerShowResolution)
          }
          aria-label="清晰度"
          placement="top"
        >
          {RESOLUTION_OPTIONS.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </Select>
        <div className={styles.footRight}>
          <span className={styles.cost}>{costHint ?? '按张计费'}</span>
          <button type="submit" className={styles.go} disabled={!canSubmit}>
            {pending ? '提交中…' : '开始生成'}
          </button>
        </div>
      </div>
    ),
  }
}
