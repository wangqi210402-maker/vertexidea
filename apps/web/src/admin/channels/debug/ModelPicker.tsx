import { Field, Select } from '@vertexidea/ui'
import type { ModelPickerProps } from './types'
import styles from './debug.module.css'

const DEFAULT_EMPTY =
  '当前模态下没有可路由模型（需渠道启用、密钥已配、模型启用）'

/** Shell-owned catalog model picker — product truth from GET /catalog/models. */
export function ModelPicker({
  catalog,
  disabled,
  emptyHint = DEFAULT_EMPTY,
}: ModelPickerProps) {
  const { models, modelId, loading, setModelId } = catalog

  if (loading) {
    return <p className={styles.stateBlock}>加载模型…</p>
  }

  if (models.length === 0) {
    return <p className={styles.empty}>{emptyHint}</p>
  }

  return (
    <div className={styles.pickerBlock}>
      <Field label="模型" htmlFor="debug-model-picker">
        <Select
          id="debug-model-picker"
          value={modelId}
          onChange={(e) => setModelId(e.target.value)}
          disabled={disabled}
        >
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.channelTitle} · {m.label} ({m.modelKey})
            </option>
          ))}
        </Select>
      </Field>
    </div>
  )
}
