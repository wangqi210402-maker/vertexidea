import type { CatalogModel } from '@vertexidea/shared'
import { CREATIVE_OUTPUT_COUNT_MAX } from '@vertexidea/shared'
import { Select, Sparkles, Upload } from '@vertexidea/ui'
import {
  MediaAttachSlot,
  mediaAttachStyles,
  type MediaRef,
} from '../../../components/media-attach'
import { channelQuoteLabel } from '../../jobs/channel-quote-label'
import styles from '../imagegen.module.css'
import type { ComposerSlots } from './ComposerShell'

type Props = {
  prompt: string
  onPromptChange: (value: string) => void
  refAssets: MediaRef[]
  refMax: number
  onPickRef: () => void
  onRemoveRef: (id: string) => void
  onReorderRef?: (from: number, to: number) => void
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
  countMax?: number
  onCountChange: (n: number) => void
  selectedModel: CatalogModel | null
  pending: boolean
}

/** Slot content for text / reference imagegen modes. */
export function promptComposerSlots({
  prompt,
  onPromptChange,
  refAssets,
  refMax,
  onPickRef,
  onRemoveRef,
  onReorderRef,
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
  countMax = CREATIVE_OUTPUT_COUNT_MAX,
  onCountChange,
  selectedModel,
  pending,
}: Props): ComposerSlots {
  const countOptions = Array.from(
    { length: Math.max(1, Math.min(CREATIVE_OUTPUT_COUNT_MAX, countMax)) },
    (_, i) => i + 1,
  )
  const costLabel = selectedModel
    ? channelQuoteLabel(selectedModel, {
        resolution: resolution || undefined,
        count,
      })
    : '—'
  return {
    attach: (
      <div className={mediaAttachStyles.attachStrip} aria-label="参考素材">
        <MediaAttachSlot
          label="参考图"
          icon={Upload}
          assets={refAssets}
          onOpen={onPickRef}
          onRemove={onRemoveRef}
          onReorder={onReorderRef}
          slotId="ref"
          max={refMax}
        />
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
          {countOptions.map((n) => (
            <option key={n} value={String(n)}>
              {`${n} 张`}
            </option>
          ))}
        </Select>
        <div className={styles.footRight}>
          <span className={styles.cost}>{costLabel}</span>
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
