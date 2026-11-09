import type { Asset, CatalogModel } from '@vertexidea/shared'
import { JOB_MAX_OUTPUTS_PHASE_A } from '@vertexidea/shared'
import { Select, Sparkles, Upload, X, cx } from '@vertexidea/ui'
import styles from '../imagegen.module.css'
import type { ComposerSlots } from './ComposerShell'

const COUNT_OPTIONS = [JOB_MAX_OUTPUTS_PHASE_A] as const

type Props = {
  prompt: string
  onPromptChange: (value: string) => void
  refAsset: Asset | null
  onPickRef: () => void
  onClearRef: () => void
  catalogModels: CatalogModel[]
  modelId: string
  onModelChange: (id: string) => void
  aspect: string
  aspectOptions: string[]
  onAspectChange: (value: string) => void
  resolution: string
  resolutionOptions: string[]
  onResolutionChange: (value: string) => void
  count: number
  onCountChange: (n: number) => void
  selectedModel: CatalogModel | null
  pending: boolean
}

/** Slot content for text / reference imagegen modes. */
export function promptComposerSlots({
  prompt,
  onPromptChange,
  refAsset,
  onPickRef,
  onClearRef,
  catalogModels,
  modelId,
  onModelChange,
  aspect,
  aspectOptions,
  onAspectChange,
  resolution,
  resolutionOptions,
  onResolutionChange,
  count,
  onCountChange,
  selectedModel,
  pending,
}: Props): ComposerSlots {
  return {
    attach: (
      <div className={styles.attachStrip} aria-label="参考素材">
        <button
          type="button"
          className={cx(styles.attach, refAsset && styles.attachHas)}
          onClick={onPickRef}
          aria-label="添加参考图"
        >
          {refAsset?.url ? (
            <>
              <img src={refAsset.url} alt="" />
              <span
                className={styles.attachClear}
                role="button"
                tabIndex={0}
                aria-label="清除参考图"
                onClick={(e) => {
                  e.stopPropagation()
                  onClearRef()
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    e.stopPropagation()
                    onClearRef()
                  }
                }}
              >
                <X size={12} />
              </span>
            </>
          ) : (
            <span className={styles.attachMeta}>
              <Upload size={14} />
              <span>参考图</span>
            </span>
          )}
        </button>
      </div>
    ),
    body: (
      <textarea
        className={styles.prompt}
        data-prompt
        value={prompt}
        onChange={(e) => onPromptChange(e.target.value)}
        placeholder="描述你要的画面，可上传参考图，或纯文生图…"
        aria-label="创意描述"
      />
    ),
    foot: (
      <div className={styles.composerFoot} role="group" aria-label="生成参数">
        {catalogModels.length > 0 ? (
          <Select
            id="imagegen-model"
            className={styles.footSelect}
            value={modelId}
            onChange={(e) => onModelChange(e.target.value)}
            aria-label="图片模型"
            placement="top"
          >
            {catalogModels.map((m) => (
              <option key={m.id} value={m.id}>
                {catalogModels.length > 1 &&
                catalogModels.some((o) => o.id !== m.id && o.label === m.label)
                  ? `${m.channelTitle} · ${m.label}`
                  : m.label}
              </option>
            ))}
          </Select>
        ) : (
          <span className={styles.chip}>无可用模型</span>
        )}
        {aspectOptions.length > 0 ? (
          <Select
            id="imagegen-aspect"
            className={styles.footSelect}
            value={aspect}
            disabled={!modelId}
            onChange={(e) => onAspectChange(e.target.value)}
            aria-label="画幅"
            placement="top"
          >
            {aspectOptions.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </Select>
        ) : null}
        {resolutionOptions.length > 0 ? (
          <Select
            id="imagegen-resolution"
            className={styles.footSelect}
            value={resolution}
            disabled={!modelId}
            onChange={(e) => onResolutionChange(e.target.value)}
            aria-label="分辨率"
            placement="top"
          >
            {resolutionOptions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </Select>
        ) : null}
        <Select
          id="imagegen-count"
          className={styles.footSelect}
          value={String(count)}
          onChange={(e) => onCountChange(Number(e.target.value))}
          aria-label="生成张数"
          placement="top"
        >
          {COUNT_OPTIONS.map((n) => (
            <option key={n} value={String(n)}>
              {`${n} 张`}
            </option>
          ))}
        </Select>
        <div className={styles.footRight}>
          <span className={styles.cost}>
            {selectedModel ? `约 ${selectedModel.pricePoints} 积分` : '—'}
          </span>
          <button
            type="submit"
            className={styles.go}
            disabled={pending || !modelId}
          >
            <Sparkles size={15} />
            {pending ? '提交中…' : '开始生成'}
          </button>
        </div>
      </div>
    ),
  }
}
