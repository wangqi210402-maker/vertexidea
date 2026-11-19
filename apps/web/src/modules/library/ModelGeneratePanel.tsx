import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import {
  MODEL_STUDIO_COUNT_MAX,
  MODEL_STUDIO_COUNT_MIN,
  MODEL_STUDIO_DEFAULT_COUNT,
  MODEL_STUDIO_PRESET_MAX,
  type ModelStudioAge,
  type ModelStudioBody,
  type ModelStudioHairStyle,
  type ModelStudioRegion,
  type ModelStudioResolution,
} from '@vertexidea/shared'
import { Button, Field, Input, Select, cx } from '@vertexidea/ui'
import { createJob } from '../../api/jobs'
import { useApiGuard } from '../../hooks/useApiGuard'
import { useJobsQueueOptional } from '../../shell/jobs-queue/JobsQueueContext'
import { submitOriginFromEvent } from '../../shell/jobs-queue/submit-origin'
import { LibraryCategoryField } from './LibraryCategoryField'
import styles from './library.module.css'

const RESOLUTION_OPTIONS: ModelStudioResolution[] = ['1K', '2K']

const AGE_OPTIONS: { value: '' | ModelStudioAge; label: string }[] = [
  { value: '', label: '随机' },
  { value: 'early twenties', label: '二十出头' },
  { value: '30s', label: '三十岁' },
  { value: '40s', label: '四十岁以上' },
]

const HAIR_OPTIONS: { value: '' | ModelStudioHairStyle; label: string }[] = [
  { value: '', label: '随机' },
  { value: 'long', label: '长发' },
  { value: 'short', label: '短发' },
  { value: 'medium', label: '中长发' },
  { value: 'curly', label: '卷发' },
  { value: 'ponytail', label: '马尾' },
  { value: 'bun', label: '盘发' },
]

const BODY_OPTIONS: { value: '' | ModelStudioBody; label: string }[] = [
  { value: '', label: '随机' },
  { value: 'slim', label: '苗条' },
  { value: 'curvy', label: '曲线' },
  { value: 'tall', label: '高挑' },
]

const REGION_OPTIONS: { value: '' | ModelStudioRegion; label: string }[] = [
  { value: '', label: '随机' },
  { value: 'chinese', label: '中国' },
  { value: 'western', label: '欧美' },
]

type Props = {
  token: string
  open: boolean
  name: string
  categoryId: string | null
  onNameChange: (value: string) => void
  onCategoryChange: (value: string | null) => void
  onCategoriesChanged?: () => void
  onCancel: () => void
  onFooterChange?: (footer: ReactNode | null) => void
}

const COUNT_PRESETS = Array.from(
  { length: MODEL_STUDIO_PRESET_MAX },
  (_, i) => i + 1,
)

function namePlan(base: string, total: number): string {
  const trimmed = base.trim()
  if (!trimmed) return '提交后关闭窗口。完成后各自起名入库，名字互不相同'
  if (total <= 1) return `提交后关闭窗口。完成后收入模特库：${trimmed}`
  return `提交后关闭窗口。完成后以「${trimmed}」为前缀，每人再加一个不同的名字`
}

function requirementLabel(text: string, kind: 'required' | 'optional') {
  return (
    <>
      {text}
      <span className={kind === 'required' ? styles.markRequired : styles.markOptional}>
        {kind === 'required' ? '必填' : '可选'}
      </span>
    </>
  )
}

function missingCountMessage(countMissing: boolean): string | null {
  if (!countMissing) return null
  return `张数请填 ${MODEL_STUDIO_COUNT_MIN}–${MODEL_STUDIO_COUNT_MAX} 的整数`
}

function resolveCount(
  mode: 'preset' | 'custom',
  preset: number,
  custom: string,
): number | null {
  if (mode === 'preset') {
    return preset >= MODEL_STUDIO_COUNT_MIN && preset <= MODEL_STUDIO_PRESET_MAX
      ? preset
      : null
  }
  const text = custom.trim()
  if (!/^\d+$/.test(text)) return null
  const n = Number(text)
  if (n < MODEL_STUDIO_COUNT_MIN || n > MODEL_STUDIO_COUNT_MAX) return null
  return n
}

/** Create-only: write the brief, choose a count, save each still as its own model. */
export function ModelGeneratePanel({
  token,
  open,
  name,
  categoryId,
  onNameChange,
  onCategoryChange,
  onCategoriesChanged,
  onCancel,
  onFooterChange,
}: Props) {
  const formId = useId()
  const { requireToken, onError, refuseIfNoPoints } = useApiGuard()
  const jobsQueue = useJobsQueueOptional()
  const idemKeyRef = useRef<string | null>(null)

  const [userPrompt, setUserPrompt] = useState('')
  const [resolution, setResolution] =
    useState<ModelStudioResolution>('2K')
  const [count, setCount] = useState(MODEL_STUDIO_DEFAULT_COUNT)
  const [countMode, setCountMode] = useState<'preset' | 'custom'>('preset')
  const [customCount, setCustomCount] = useState('')
  const [region, setRegion] = useState<'' | ModelStudioRegion>('')
  const [age, setAge] = useState<'' | ModelStudioAge>('')
  const [hairStyle, setHairStyle] = useState<'' | ModelStudioHairStyle>('')
  const [body, setBody] = useState<'' | ModelStudioBody>('')
  const [submitting, setSubmitting] = useState(false)
  const [alertMessage, setAlertMessage] = useState<string | null>(null)
  const [checked, setChecked] = useState(false)
  const [seenOpen, setSeenOpen] = useState(open)

  if (open !== seenOpen) {
    setSeenOpen(open)
    if (open) {
      setUserPrompt('')
      setResolution('2K')
      setCount(MODEL_STUDIO_DEFAULT_COUNT)
      setCountMode('preset')
      setCustomCount('')
      setRegion('')
      setAge('')
      setHairStyle('')
      setBody('')
      setSubmitting(false)
      setAlertMessage(null)
      setChecked(false)
      idemKeyRef.current = null
    }
  }

  const resolvedCount = resolveCount(countMode, count, customCount)
  const formLocked = submitting
  const countMissing = resolvedCount == null
  const countError = checked && countMissing
  const requiredHint = checked ? missingCountMessage(countMissing) : null

  async function onGenerate(e: FormEvent) {
    e.preventDefault()
    if (submitting) return
    const batch = resolveCount(countMode, count, customCount)
    if (batch == null) {
      setChecked(true)
      setAlertMessage(null)
      document.getElementById(`${formId}-custom-count`)?.focus()
      return
    }
    if (refuseIfNoPoints()) return

    setSubmitting(true)
    setAlertMessage(null)
    const origin = submitOriginFromEvent(e)
    const idemKey = idemKeyRef.current ?? crypto.randomUUID()
    idemKeyRef.current = idemKey
    const trimmedPrompt = userPrompt.trim()
    const trimmedName = name.trim()

    try {
      const auth = requireToken()
      await createJob(
        auth,
        {
          module: 'effectgen',
          feature: 'model-studio',
          input: {
            feature: 'model-studio',
            ...(trimmedName ? { name: trimmedName } : {}),
            categoryId,
            ...(trimmedPrompt ? { userPrompt: trimmedPrompt } : {}),
            count: batch,
            resolution,
            ...(region ? { region } : {}),
            ...(age ? { age } : {}),
            ...(hairStyle ? { hairStyle } : {}),
            ...(body ? { body } : {}),
          },
        },
        idemKey,
      )
      idemKeyRef.current = null
      jobsQueue?.notifyJobCreated(origin)
      onCancel()
    } catch (err) {
      setAlertMessage(onError(err))
      setSubmitting(false)
    }
  }

  useEffect(() => {
    if (!onFooterChange) return
    const batchLabel = resolvedCount == null ? '' : String(resolvedCount)
    onFooterChange(
      <>
        {requiredHint || alertMessage ? (
          <p className={cx(styles.flash, styles.generateFooterFlash)} role="alert">
            {requiredHint ?? alertMessage}
          </p>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          disabled={submitting}
          onClick={onCancel}
        >
          取消
        </Button>
        <Button type="submit" form={formId} disabled={submitting}>
          {submitting
            ? '提交中…'
            : batchLabel
              ? `生成 ${batchLabel} 位并入库`
              : '生成并入库'}
        </Button>
      </>,
    )
    return () => onFooterChange(null)
  }, [
    onFooterChange,
    onCancel,
    alertMessage,
    requiredHint,
    formId,
    submitting,
    resolvedCount,
  ])

  const plan =
    resolvedCount == null ? '' : namePlan(name, resolvedCount)

  return (
    <form
      id={formId}
      className={styles.generateLayout}
      onSubmit={onGenerate}
    >
      <div className={styles.generateLeft}>
        <section className={styles.generateSection}>
          <p className={styles.uploadSectionLabel}>基本信息</p>
          <div className={styles.generateFields}>
            <Field
              label={requirementLabel('名称', 'optional')}
              htmlFor={`${formId}-name`}
              hint="留空则每位单独起名。只出 1 张时，填写的名称会直接使用；多张时只作前缀，后面再加各自的名字"
            >
              <Input
                id={`${formId}-name`}
                value={name}
                onChange={(e) => onNameChange(e.target.value)}
                placeholder="留空则随机起名"
                disabled={formLocked}
              />
            </Field>
            <LibraryCategoryField
              token={token}
              kind="model"
              formId={`${formId}-gen`}
              value={categoryId}
              disabled={formLocked}
              mark="optional"
              onChange={onCategoryChange}
              onCategoriesChanged={onCategoriesChanged}
            />
          </div>
        </section>

        <section className={styles.generateSection}>
          <p className={styles.uploadSectionLabel}>模特设计</p>
          <Field
            label={requirementLabel('描述长相与身材', 'optional')}
            htmlFor={`${formId}-prompt`}
            hint="写了就以这段为准。没写到的项目才看右边；标成随机的，每一位都会不一样"
          >
            <textarea
              id={`${formId}-prompt`}
              className={styles.generatePrompt}
              value={userPrompt}
              onChange={(e) => setUserPrompt(e.target.value)}
              placeholder="例：40岁以上的中年女模特 长发 短裙 中国面孔"
              disabled={formLocked}
              rows={6}
            />
          </Field>
        </section>
      </div>

      <section className={styles.generateBatch} aria-label="这一批">
        <div className={styles.generateBatchHead}>
          <p className={styles.uploadSectionLabel}>这一批</p>
          <p className={styles.generateBatchLead}>
            一次出完。每一位都符合要求，但不是同一个人。提交后窗口关闭，进度在任务中心。
          </p>
        </div>
        <div className={styles.countField}>
          <span className={styles.countLabel} id={`${formId}-count`}>
            张数
            <span className={styles.markRequired}>必填</span>
          </span>
          <div className={styles.countRow}>
            <div
              className={cx(styles.countChoices, countError && styles.countChoicesInvalid)}
              role="group"
              aria-labelledby={`${formId}-count`}
              aria-invalid={countError || undefined}
            >
              {COUNT_PRESETS.map((n) => {
                const on = countMode === 'preset' && count === n
                return (
                  <button
                    key={n}
                    type="button"
                    className={cx(styles.countChoice, on && styles.countChoiceOn)}
                    aria-pressed={on}
                    disabled={formLocked}
                    onClick={() => {
                      setCountMode('preset')
                      setCount(n)
                    }}
                  >
                    {n}
                  </button>
                )
              })}
              <button
                type="button"
                className={cx(
                  styles.countChoice,
                  countMode === 'custom' && styles.countChoiceOn,
                )}
                aria-pressed={countMode === 'custom'}
                disabled={formLocked}
                onClick={() => setCountMode('custom')}
              >
                自定义
              </button>
            </div>
            {countMode === 'custom' ? (
              <Input
                id={`${formId}-custom-count`}
                value={customCount}
                inputMode="numeric"
                placeholder={`${MODEL_STUDIO_COUNT_MIN}–${MODEL_STUDIO_COUNT_MAX}`}
                aria-label={`自定义张数，${MODEL_STUDIO_COUNT_MIN} 到 ${MODEL_STUDIO_COUNT_MAX}`}
                aria-invalid={countError || undefined}
                disabled={formLocked}
                className={cx(styles.countCustom, countError && styles.inputInvalid)}
                onChange={(e) => setCustomCount(e.target.value.replace(/[^\d]/g, ''))}
              />
            ) : null}
          </div>
          {countError ? (
            <p className={styles.fieldError} role="alert">
              {`请填 ${MODEL_STUDIO_COUNT_MIN}–${MODEL_STUDIO_COUNT_MAX} 的整数`}
            </p>
          ) : null}
        </div>
        <div className={styles.generateParams} role="group" aria-label="生成参数">
            <Field label={requirementLabel('清晰度', 'optional')} htmlFor={`${formId}-resolution`}>
              <Select
                id={`${formId}-resolution`}
                value={resolution}
                onChange={(e) =>
                  setResolution(e.target.value as ModelStudioResolution)
                }
                disabled={formLocked}
                placement="top"
              >
                {RESOLUTION_OPTIONS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={requirementLabel('人种', 'optional')} htmlFor={`${formId}-region`}>
              <Select
                id={`${formId}-region`}
                value={region}
                onChange={(e) =>
                  setRegion(e.target.value as '' | ModelStudioRegion)
                }
                disabled={formLocked}
                placement="top"
              >
                {REGION_OPTIONS.map((o) => (
                  <option key={o.value || 'any'} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={requirementLabel('年龄', 'optional')} htmlFor={`${formId}-age`}>
              <Select
                id={`${formId}-age`}
                value={age}
                onChange={(e) =>
                  setAge(e.target.value as '' | ModelStudioAge)
                }
                disabled={formLocked}
                placement="top"
              >
                {AGE_OPTIONS.map((o) => (
                  <option key={o.value || 'any'} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={requirementLabel('发型', 'optional')} htmlFor={`${formId}-hair`}>
              <Select
                id={`${formId}-hair`}
                value={hairStyle}
                onChange={(e) =>
                  setHairStyle(e.target.value as '' | ModelStudioHairStyle)
                }
                disabled={formLocked}
                placement="top"
              >
                {HAIR_OPTIONS.map((o) => (
                  <option key={o.value || 'any'} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={requirementLabel('身材', 'optional')} htmlFor={`${formId}-body`}>
              <Select
                id={`${formId}-body`}
                value={body}
                onChange={(e) =>
                  setBody(e.target.value as '' | ModelStudioBody)
                }
                disabled={formLocked}
                placement="top"
              >
                {BODY_OPTIONS.map((o) => (
                  <option key={o.value || 'any'} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        <p className={styles.generateRunNote}>
          {resolvedCount == null
            ? `自定义张数请填 ${MODEL_STUDIO_COUNT_MIN}–${MODEL_STUDIO_COUNT_MAX}`
            : plan}
        </p>
      </section>
    </form>
  )
}
