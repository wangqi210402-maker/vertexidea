import {
  EFFECT_STILL_MAX_INPUT_IMAGES,
  WHITE_BG_ROUND_MAX,
  type VertexProductDef,
  type WhiteBgAngleId,
  type WhiteBgResolution,
} from '@vertexidea/shared'
import { Select, Upload } from '@vertexidea/ui'
import {
  MediaAttachSlot,
  mediaAttachStyles,
  type MediaRef,
} from '../../../components/media-attach'
import styles from '../imagegen.module.css'
import { AngleViewPicker } from './AngleViewPicker'
import type { ComposerSlots } from './ComposerShell'

const RESOLUTION_OPTIONS: WhiteBgResolution[] = ['2K', '4K']

type Props = {
  product: VertexProductDef
  assets: MediaRef[]
  prompt: string
  onPromptChange: (value: string) => void
  angles: readonly WhiteBgAngleId[]
  onToggleAngle: (id: WhiteBgAngleId) => void
  rounds: number
  onRoundsChange: (value: number) => void
  resolution: WhiteBgResolution
  onResolutionChange: (value: WhiteBgResolution) => void
  pending: boolean
  costHint: string | null
  onPick: () => void
  onRemove: (id: string) => void
}

/** Same-model white-background composer. Fills ComposerShell, no outer frame. */
export function whiteBgComposerSlots({
  product,
  assets,
  prompt,
  onPromptChange,
  angles,
  onToggleAngle,
  rounds,
  onRoundsChange,
  resolution,
  onResolutionChange,
  pending,
  costHint,
  onPick,
  onRemove,
}: Props): ComposerSlots {
  const overLimit = assets.length > EFFECT_STILL_MAX_INPUT_IMAGES
  const canSubmit =
    !pending && assets.length > 0 && angles.length > 0 && !overLimit
  const sheets = Math.max(1, angles.length) * rounds

  return {
    attach: (
      <div className={mediaAttachStyles.attachStrip} aria-label="同一型号商品图">
        <MediaAttachSlot
          label="商品图"
          icon={Upload}
          assets={assets}
          onOpen={onPick}
          onRemove={onRemove}
          max={EFFECT_STILL_MAX_INPUT_IMAGES}
          indexOffset={1}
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
          placeholder={`选填。一次只放同一型号，图1为取色基准，最多 ${EFFECT_STILL_MAX_INPUT_IMAGES} 张。默认 1 次，每次按勾选角度出齐；多种颜色时写明要哪一个，例如：只要黑色；质感照图2。`}
          aria-label="白底图补充说明（选填）"
        />
        {overLimit ? (
          <p className={styles.composerInlineError} role="alert">
            商品图 {assets.length} 张，超过当前生图模型上限{' '}
            {EFFECT_STILL_MAX_INPUT_IMAGES} 张，请减少后再试
          </p>
        ) : null}
      </div>
    ),
    foot: (
      <div className={styles.composerFoot} role="group" aria-label="白底图参数">
        <AngleViewPicker angles={angles} onToggle={onToggleAngle} />
        <span className={styles.chip} aria-label="产品">
          {product.displayName}
        </span>
        <span className={styles.chip} aria-label="画幅">
          1:1
        </span>
        <Select
          id="white-bg-resolution"
          className={styles.footSelect}
          value={resolution}
          onChange={(e) => onResolutionChange(e.target.value as WhiteBgResolution)}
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
          id="white-bg-rounds"
          className={styles.footSelect}
          value={String(rounds)}
          onChange={(e) => onRoundsChange(Number(e.target.value))}
          aria-label="次数"
          placement="top"
        >
          {Array.from({ length: WHITE_BG_ROUND_MAX }, (_, index) => {
            const n = index + 1
            const nSheets = Math.max(1, angles.length) * n
            return (
              <option key={n} value={n}>
                {n} 次 · {nSheets} 张
              </option>
            )
          })}
        </Select>
        <div className={styles.footRight}>
          <span className={styles.cost}>{costHint ?? `按角度×次数计费 · ${sheets} 张`}</span>
          <button type="submit" className={styles.go} disabled={!canSubmit}>
            {pending ? '提交中…' : '开始生成'}
          </button>
        </div>
      </div>
    ),
  }
}
