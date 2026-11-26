import { useEffect, useId, useRef, useState } from 'react'
import {
  BUYER_SHOW_ASPECT_RATIOS,
  BUYER_SHOW_COUNT_MAX,
  BUYER_SHOW_COUNT_MIN,
  BUYER_SHOW_COUNT_PRESETS,
  EFFECT_STILL_MAX_INPUT_IMAGES,
  buyerShowAspectLabel,
  type BuyerShowResolution,
} from '@vertexidea/shared'
import { Check, ChevronDown, Grid, Input, Layers, Package, Select, User, cx } from '@vertexidea/ui'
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

function countTriggerLabel(choice: BuyerShowCountChoice, custom: string): string {
  if (choice === 'custom') {
    const trimmed = custom.trim()
    return trimmed ? `${trimmed} 张` : '自定义'
  }
  return `${choice} 张`
}

function BuyerShowCountPicker({
  choice,
  custom,
  pending,
  onChoice,
  onCustom,
}: {
  choice: BuyerShowCountChoice
  custom: string
  pending: boolean
  onChoice: (value: BuyerShowCountChoice) => void
  onCustom: (value: string) => void
}) {
  const panelId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  useEffect(() => {
    if (open && choice === 'custom') inputRef.current?.focus()
  }, [open, choice])

  return (
    <div ref={rootRef} className={cx(styles.anglePicker, open && styles.anglePickerOpen)}>
      <button
        type="button"
        className={cx(styles.chip, styles.angleTrigger, open && styles.chipOn)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label="张数"
        disabled={pending}
        onClick={() => setOpen((value) => !value)}
      >
        <span className={styles.angleTriggerValue}>{countTriggerLabel(choice, custom)}</span>
        <ChevronDown size={14} className={styles.angleChevron} aria-hidden />
      </button>
      {open ? (
        <div
          id={panelId}
          className={cx(styles.anglePanel, styles.countPanel)}
          role="dialog"
          aria-label="选择张数"
        >
          <div className={styles.countList} role="radiogroup" aria-label="张数">
            {BUYER_SHOW_COUNT_PRESETS.map((item) => {
              const on = choice === item
              return (
                <button
                  key={item}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  className={cx(styles.countOption, on && styles.countOptionOn)}
                  onClick={() => {
                    onChoice(item)
                    setOpen(false)
                  }}
                >
                  <span>{item} 张</span>
                  {on ? <Check size={14} aria-hidden /> : null}
                </button>
              )
            })}
            <button
              type="button"
              role="radio"
              aria-checked={choice === 'custom'}
              className={cx(styles.countOption, choice === 'custom' && styles.countOptionOn)}
              onClick={() => onChoice('custom')}
            >
              <span>自定义</span>
              {choice === 'custom' ? <Check size={14} aria-hidden /> : null}
            </button>
          </div>
          {choice === 'custom' ? (
            <div className={styles.countCustom}>
              <Input
                ref={inputRef}
                value={custom}
                inputMode="numeric"
                aria-label="自定义张数"
                disabled={pending}
                placeholder={`${BUYER_SHOW_COUNT_MIN}–${BUYER_SHOW_COUNT_MAX}`}
                onChange={(e) => onCustom(e.target.value.replace(/[^\d]/g, ''))}
              />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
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
  onReorderProduct?: (from: number, to: number) => void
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
  onReorderProduct,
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
      <div className={mediaAttachStyles.attachStrip} aria-label="种草素材">
        <MediaAttachSlot
          label="商品图"
          icon={Package}
          assets={productAssets}
          onOpen={onPickProduct}
          onRemove={onRemoveProduct}
          onReorder={onReorderProduct}
          slotId="product"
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
          alignTop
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
          placeholder="选填。写出想要的种草素材，例如冬天通勤、不要露正脸、在咖啡馆。提交后按张分别写提示词再逐张生成。"
          aria-label="种草素材说明（选填）"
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
      <div className={styles.composerFoot} role="group" aria-label="种草素材参数">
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
        <BuyerShowCountPicker
          choice={countChoice}
          custom={customCount}
          pending={pending}
          onChoice={onCountChoice}
          onCustom={onCustomCount}
        />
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
