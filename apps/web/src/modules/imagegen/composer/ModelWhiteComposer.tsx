import {
  EFFECT_STILL_MAX_INPUT_IMAGES,
  MODEL_WHITE_IMAGES_PER_ROUND,
  MODEL_WHITE_ROUND_MAX,
  type ModelWhiteResolution,
  type VertexProductDef,
} from '@vertexidea/shared'
import { Select, Upload } from '@vertexidea/ui'
import {
  MediaAttachSlot,
  mediaAttachStyles,
  type MediaRef,
} from '../../../components/media-attach'
import styles from '../imagegen.module.css'
import type { ComposerSlots } from './ComposerShell'

const RESOLUTION_OPTIONS: ModelWhiteResolution[] = ['1K', '2K', '4K']

type Props = {
  product: VertexProductDef
  productAssets: MediaRef[]
  identity: MediaRef | null
  fullbody: MediaRef | null
  garment: MediaRef | null
  prompt: string
  onPromptChange: (value: string) => void
  rounds: number
  onRoundsChange: (value: number) => void
  resolution: ModelWhiteResolution
  onResolutionChange: (value: ModelWhiteResolution) => void
  pending: boolean
  costHint: string | null
  onPickProduct: () => void
  onPickModel: () => void
  onPickGarment: () => void
  onRemoveProduct: (id: string) => void
  onRemoveModel: (id: string) => void
  onClearGarment: () => void
}

/** White-background model stills: product + model, optional garment. */
export function modelWhiteComposerSlots({
  product,
  productAssets,
  identity,
  fullbody,
  garment,
  prompt,
  onPromptChange,
  rounds,
  onRoundsChange,
  resolution,
  onResolutionChange,
  pending,
  costHint,
  onPickProduct,
  onPickModel,
  onPickGarment,
  onRemoveProduct,
  onRemoveModel,
  onClearGarment,
}: Props): ComposerSlots {
  const modelLead = identity?.url ? identity : fullbody?.url ? fullbody : null
  const modelAssets = modelLead ? [modelLead] : []
  const reserved = 2 + (garment?.url ? 1 : 0)
  const inputCount = productAssets.length + reserved
  const overLimit = inputCount > EFFECT_STILL_MAX_INPUT_IMAGES
  const productMax = Math.max(1, EFFECT_STILL_MAX_INPUT_IMAGES - reserved)
  const canSubmit =
    !pending &&
    productAssets.length > 0 &&
    Boolean(identity?.url) &&
    Boolean(fullbody?.url) &&
    !overLimit

  return {
    attach: (
      <div className={mediaAttachStyles.attachStrip} aria-label="白底模特素材">
        <MediaAttachSlot
          label="商品图"
          icon={Upload}
          assets={productAssets}
          onOpen={onPickProduct}
          onRemove={onRemoveProduct}
          max={productMax}
          indexOffset={1}
        />
        <span className={mediaAttachStyles.attachSep} aria-hidden />
        <MediaAttachSlot
          label="模特"
          icon={Upload}
          assets={modelAssets}
          onOpen={onPickModel}
          onRemove={onRemoveModel}
          single
          indexOffset={productAssets.length + 1}
        />
        <span className={mediaAttachStyles.attachSep} aria-hidden />
        <MediaAttachSlot
          label="服装"
          icon={Upload}
          assets={garment ? [garment] : []}
          onOpen={onPickGarment}
          onRemove={onClearGarment}
          single
          indexOffset={productAssets.length + modelAssets.length + 1}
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
          placeholder="选填。默认 1 次，每次一张站姿、一张坐姿。不选服装时穿着模特原来的衣服。多种颜色时写明要哪一个，例如：只要黑色。"
          aria-label="白底模特补充说明（选填）"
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
      <div className={styles.composerFoot} role="group" aria-label="白底模特参数">
        <span className={styles.chip} aria-label="产品">
          {product.displayName}
        </span>
        <span className={styles.chip} aria-label="画幅">
          2:3
        </span>
        <Select
          id="model-white-resolution"
          className={styles.footSelect}
          value={resolution}
          onChange={(e) =>
            onResolutionChange(e.target.value as ModelWhiteResolution)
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
        <Select
          id="model-white-rounds"
          className={styles.footSelect}
          value={String(rounds)}
          onChange={(e) => onRoundsChange(Number(e.target.value))}
          aria-label="次数"
          placement="top"
        >
          {Array.from({ length: MODEL_WHITE_ROUND_MAX }, (_, index) => {
            const n = index + 1
            const sheets = n * MODEL_WHITE_IMAGES_PER_ROUND
            return (
              <option key={n} value={n}>
                {n} 次 · {sheets} 张
              </option>
            )
          })}
        </Select>
        <div className={styles.footRight}>
          <span className={styles.cost}>{costHint ?? '按姿势计费'}</span>
          <button type="submit" className={styles.go} disabled={!canSubmit}>
            {pending ? '提交中…' : '开始生成'}
          </button>
        </div>
      </div>
    ),
  }
}
