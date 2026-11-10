import {
  EFFECT_STILL_MAX_INPUT_IMAGES,
  type VertexProductDef,
} from '@vertexidea/shared'
import { Upload } from '@vertexidea/ui'
import {
  MediaAttachSlot,
  mediaAttachStyles,
  type MediaRef,
} from '../../../components/media-attach'
import styles from '../imagegen.module.css'
import type { ComposerSlots } from './ComposerShell'

type Props = {
  product: VertexProductDef
  productAssets: MediaRef[]
  identity: MediaRef | null
  fullbody: MediaRef | null
  garment: MediaRef | null
  prompt: string
  onPromptChange: (value: string) => void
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
  pending,
  costHint,
  onPickProduct,
  onPickModel,
  onPickGarment,
  onRemoveProduct,
  onRemoveModel,
  onClearGarment,
}: Props): ComposerSlots {
  const modelAssets = [identity, fullbody].filter((item): item is MediaRef =>
    Boolean(item?.url),
  )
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
          max={2}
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
          placeholder="选填。一次出 6 张 2K 纯白底全身图：站姿 3 张、坐白方块 3 张。多种颜色时写明要哪一个，例如：只要黑色。"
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
        <span className={styles.chip} aria-label="清晰度">
          2K
        </span>
        <span className={styles.chip} aria-label="张数">
          6 张
        </span>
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
