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
  MODEL_STUDIO_DEFAULT_COUNT,
  displayCompactThumbUrl,
  isTerminalJobStatus,
  jobStatusLabelZh,
  type Job,
  type JobOutput,
  type LibraryModelDetail,
  type ModelStudioAge,
  type ModelStudioBody,
  type ModelStudioHairStyle,
  type ModelStudioRegion,
  type ModelStudioResolution,
  type RegisterLibraryModelSlotRequest,
} from '@vertexidea/shared'
import { Button, Field, Input, Select, Upload, cx } from '@vertexidea/ui'
import { createJob, fetchJob } from '../../api/jobs'
import {
  createLibraryModel,
  putLibraryModelSlots,
} from '../../api/library'
import { SignedMediaImg } from '../../components/SignedMediaImg'
import { useApiGuard } from '../../hooks/useApiGuard'
import { useJobsQueueOptional } from '../../shell/jobs-queue/JobsQueueContext'
import { submitOriginFromEvent } from '../../shell/jobs-queue/submit-origin'
import { LibraryCategoryField } from './LibraryCategoryField'
import styles from './library.module.css'

const RESOLUTION_OPTIONS: ModelStudioResolution[] = ['1K', '2K', '4K']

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
  onSaved?: (model: LibraryModelDetail) => void
  onCancel: () => void
  onFooterChange?: (footer: ReactNode | null) => void
}

function outputThumb(out: JobOutput): string {
  return (
    displayCompactThumbUrl({ thumbUrl: out.thumbUrl }) ||
    out.url?.trim() ||
    ''
  )
}

function slotsFromSelection(
  outputs: JobOutput[],
  identityId: string,
  fullbodyId: string,
): RegisterLibraryModelSlotRequest[] | null {
  const identity = outputs.find((o) => o.id === identityId)
  const fullbody = outputs.find((o) => o.id === fullbodyId)
  if (!identity?.objectKey || !fullbody?.objectKey) return null
  return [
    {
      role: 'identity',
      objectKey: identity.objectKey,
      thumbObjectKey: identity.thumbObjectKey ?? null,
      sortOrder: 0,
    },
    {
      role: 'fullbody',
      objectKey: fullbody.objectKey,
      thumbObjectKey: fullbody.thumbObjectKey ?? null,
      sortOrder: 1,
    },
  ]
}

/** Create-only: virtual model design → pick outputs → register library model. */
export function ModelGeneratePanel({
  token,
  open,
  name,
  categoryId,
  onNameChange,
  onCategoryChange,
  onCategoriesChanged,
  onSaved,
  onCancel,
  onFooterChange,
}: Props) {
  const formId = useId()
  const { requireToken, onError } = useApiGuard()
  const jobsQueue = useJobsQueueOptional()
  const idemKeyRef = useRef<string | null>(null)
  const createActionRef = useRef<() => void>(() => {})

  const [userPrompt, setUserPrompt] = useState('')
  const [resolution, setResolution] =
    useState<ModelStudioResolution>('2K')
  const [count, setCount] = useState(MODEL_STUDIO_DEFAULT_COUNT)
  const [region, setRegion] = useState<'' | ModelStudioRegion>('')
  const [age, setAge] = useState<'' | ModelStudioAge>('')
  const [hairStyle, setHairStyle] = useState<'' | ModelStudioHairStyle>('')
  const [body, setBody] = useState<'' | ModelStudioBody>('')
  const [job, setJob] = useState<Job | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [alertMessage, setAlertMessage] = useState<string | null>(null)
  const [identityOutId, setIdentityOutId] = useState<string | null>(null)
  const [fullbodyOutId, setFullbodyOutId] = useState<string | null>(null)
  const [seenOpen, setSeenOpen] = useState(open)

  if (open !== seenOpen) {
    setSeenOpen(open)
    if (open) {
      setUserPrompt('')
      setResolution('2K')
      setCount(MODEL_STUDIO_DEFAULT_COUNT)
      setRegion('')
      setAge('')
      setHairStyle('')
      setBody('')
      setJob(null)
      setSubmitting(false)
      setSaving(false)
      setAlertMessage(null)
      setIdentityOutId(null)
      setFullbodyOutId(null)
      idemKeyRef.current = null
    }
  }

  useEffect(() => {
    if (!open || !job?.id) return
    if (isTerminalJobStatus(job.status)) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const poll = async () => {
      try {
        const fresh = await fetchJob(token, job.id)
        if (cancelled) return
        setJob(fresh)
        if (!isTerminalJobStatus(fresh.status)) {
          timer = setTimeout(() => {
            void poll()
          }, 2000)
        }
      } catch (err) {
        if (cancelled) return
        setAlertMessage(onError(err))
      }
    }

    timer = setTimeout(() => {
      void poll()
    }, 1500)
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [open, job?.id, job?.status, token, onError])

  const busy = submitting || saving
  const outputs = (job?.outputs ?? []).filter(
    (o) => o.kind === 'image' && (o.url || o.thumbUrl || o.objectKey),
  )
  const jobRunning = Boolean(job && !isTerminalJobStatus(job.status))
  const canGenerate = !busy && !jobRunning
  const canCreate =
    Boolean(identityOutId && fullbodyOutId) &&
    !busy &&
    !jobRunning &&
    outputs.length > 0

  async function onGenerate(e: FormEvent) {
    e.preventDefault()

    setSubmitting(true)
    setAlertMessage(null)
    setIdentityOutId(null)
    setFullbodyOutId(null)
    const origin = submitOriginFromEvent(e)
    const idemKey = idemKeyRef.current ?? crypto.randomUUID()
    idemKeyRef.current = idemKey
    const trimmedPrompt = userPrompt.trim()

    try {
      const auth = requireToken()
      const created = await createJob(
        auth,
        {
          module: 'effectgen',
          feature: 'model-studio',
          input: {
            feature: 'model-studio',
            ...(trimmedPrompt ? { userPrompt: trimmedPrompt } : {}),
            count,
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
      setJob(created)
      jobsQueue?.notifyJobCreated(origin)
    } catch (err) {
      setAlertMessage(onError(err))
    } finally {
      setSubmitting(false)
    }
  }

  async function onCreateFromSelection() {
    const trimmed = name.trim()
    if (!trimmed) {
      setAlertMessage('请填写模特名称')
      return
    }
    if (!identityOutId || !fullbodyOutId) {
      setAlertMessage('请各选一张图作为身份与全身')
      return
    }
    const slots = slotsFromSelection(
      job?.outputs ?? [],
      identityOutId,
      fullbodyOutId,
    )
    if (!slots) {
      setAlertMessage('所选输出缺少可用对象键，请等待任务完成或重选')
      return
    }

    setSaving(true)
    setAlertMessage(null)
    try {
      const auth = requireToken()
      let model = await createLibraryModel(
        auth,
        {
          name: trimmed,
          categoryId,
        },
        crypto.randomUUID(),
      )
      model = await putLibraryModelSlots(
        auth,
        model.id,
        { slots },
        crypto.randomUUID(),
      )
      onSaved?.(model)
    } catch (err) {
      setAlertMessage(onError(err))
    } finally {
      setSaving(false)
    }
  }

  createActionRef.current = () => {
    void onCreateFromSelection()
  }

  useEffect(() => {
    if (!onFooterChange) return
    const hasOutputs = outputs.length > 0 && !jobRunning
    onFooterChange(
      <>
        {alertMessage ? (
          <p className={cx(styles.flash, styles.generateFooterFlash)} role="alert">
            {alertMessage}
          </p>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          disabled={busy}
          onClick={onCancel}
        >
          取消
        </Button>
        {hasOutputs ? (
          <Button
            type="submit"
            form={formId}
            variant="ghost"
            disabled={!canGenerate}
          >
            再次生成
          </Button>
        ) : null}
        {canCreate ? (
          <Button
            type="button"
            disabled={!canCreate}
            onClick={() => createActionRef.current()}
          >
            {saving ? '创建中…' : '用所选创建模特'}
          </Button>
        ) : (
          <Button type="submit" form={formId} disabled={!canGenerate}>
            {submitting
              ? '提交中…'
              : jobRunning
                ? '生成中…'
                : '按我的要求生成'}
          </Button>
        )}
      </>,
    )
    return () => onFooterChange(null)
  }, [
    onFooterChange,
    onCancel,
    alertMessage,
    busy,
    canCreate,
    canGenerate,
    formId,
    saving,
    submitting,
    jobRunning,
    outputs.length,
  ])

  const identityOut = outputs.find((o) => o.id === identityOutId) ?? null
  const fullbodyOut = outputs.find((o) => o.id === fullbodyOutId) ?? null

  return (
    <div className={styles.generateLayout}>
      <form
        id={formId}
        className={styles.generateLeft}
        onSubmit={onGenerate}
      >
        <section className={styles.generateSection}>
          <p className={styles.uploadSectionLabel}>基本信息</p>
          <div className={styles.generateFields}>
            <Field label="名称" htmlFor={`${formId}-name`}>
              <Input
                id={`${formId}-name`}
                value={name}
                onChange={(e) => onNameChange(e.target.value)}
                placeholder="如：模特 A"
                disabled={busy}
                required
              />
            </Field>
            <LibraryCategoryField
              token={token}
              kind="model"
              formId={`${formId}-gen`}
              value={categoryId}
              disabled={busy}
              onChange={onCategoryChange}
              onCategoriesChanged={onCategoriesChanged}
            />
          </div>
        </section>

        <section className={styles.generateSection}>
          <p className={styles.uploadSectionLabel}>模特设计</p>
          <Field
            label="描述长相与身材"
            htmlFor={`${formId}-prompt`}
            hint="可选；有描述时以描述为主，下方参数作补充，由 DeepSeek 写生图提示词"
          >
            <textarea
              id={`${formId}-prompt`}
              className={styles.generatePrompt}
              value={userPrompt}
              onChange={(e) => setUserPrompt(e.target.value)}
              placeholder="例：40岁以上的中年女模特 长发 短裙 中国面孔"
              disabled={busy || jobRunning}
              rows={3}
            />
          </Field>
        </section>

        <section className={styles.generateSection}>
          <p className={styles.uploadSectionLabel}>生成参数</p>
          <div className={styles.generateParams} role="group" aria-label="生成参数">
            <Field label="清晰度" htmlFor={`${formId}-resolution`}>
              <Select
                id={`${formId}-resolution`}
                value={resolution}
                onChange={(e) =>
                  setResolution(e.target.value as ModelStudioResolution)
                }
                disabled={busy || jobRunning}
                placement="top"
              >
                {RESOLUTION_OPTIONS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="张数" htmlFor={`${formId}-count`}>
              <Select
                id={`${formId}-count`}
                value={String(count)}
                onChange={(e) => setCount(Number(e.target.value))}
                disabled={busy || jobRunning}
                placement="top"
              >
                {Array.from({ length: MODEL_STUDIO_COUNT_MAX }, (_, i) => {
                  const n = i + 1
                  return (
                    <option key={n} value={n}>
                      {n} 张
                    </option>
                  )
                })}
              </Select>
            </Field>
          </div>
          <div className={styles.generateParams}>
            <Field label="人种" htmlFor={`${formId}-region`}>
              <Select
                id={`${formId}-region`}
                value={region}
                onChange={(e) =>
                  setRegion(e.target.value as '' | ModelStudioRegion)
                }
                disabled={busy || jobRunning}
                placement="top"
              >
                {REGION_OPTIONS.map((o) => (
                  <option key={o.value || 'any'} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="年龄" htmlFor={`${formId}-age`}>
              <Select
                id={`${formId}-age`}
                value={age}
                onChange={(e) =>
                  setAge(e.target.value as '' | ModelStudioAge)
                }
                disabled={busy || jobRunning}
                placement="top"
              >
                {AGE_OPTIONS.map((o) => (
                  <option key={o.value || 'any'} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className={styles.generateParams}>
            <Field label="发型" htmlFor={`${formId}-hair`}>
              <Select
                id={`${formId}-hair`}
                value={hairStyle}
                onChange={(e) =>
                  setHairStyle(e.target.value as '' | ModelStudioHairStyle)
                }
                disabled={busy || jobRunning}
                placement="top"
              >
                {HAIR_OPTIONS.map((o) => (
                  <option key={o.value || 'any'} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="身材" htmlFor={`${formId}-body`}>
              <Select
                id={`${formId}-body`}
                value={body}
                onChange={(e) =>
                  setBody(e.target.value as '' | ModelStudioBody)
                }
                disabled={busy || jobRunning}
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
        </section>
      </form>

      <aside className={styles.generateRight}>
        <div className={styles.generateRightHead}>
          <div>
            <p className={styles.uploadSectionLabel}>生成结果</p>
            <h3 className={styles.generateRightTitle}>虚拟模特成片</h3>
          </div>
          {job ? (
            <span
              className={cx(
                styles.generateStatusPill,
                jobRunning && styles.generateStatusPillRun,
                (job.status === 'failed' || job.status === 'cancelled') &&
                  styles.generateStatusPillBad,
                job.status === 'succeeded' && styles.generateStatusPillOk,
              )}
            >
              {jobStatusLabelZh(job.status)}
              {typeof job.progress === 'number' && jobRunning
                ? ` ${Math.round(job.progress)}%`
                : ''}
            </span>
          ) : null}
        </div>

        {!job ? (
          <div className={styles.generateStageEmpty}>
            <div className={styles.generateStageIcon} aria-hidden>
              <Upload size={20} />
            </div>
            <p className={styles.generateStageTitle}>设置参数后开始生成</p>
            <p className={styles.generateStageHint}>
              生成棚拍成片后，在此勾选身份图与全身图，再入库为新模特
            </p>
            <ul className={styles.generateChecklist}>
              <li>设定参数</li>
              <li>等待出图</li>
              <li>选身份与全身</li>
            </ul>
          </div>
        ) : outputs.length === 0 ? (
          <div className={styles.generateStageEmpty}>
            <p className={styles.generateStageTitle}>
              {jobRunning
                ? '正在出图…'
                : job.status === 'failed' || job.status === 'cancelled'
                  ? '未产出图片'
                  : '暂无输出'}
            </p>
            <p className={styles.generateStageHint}>
              {jobRunning
                ? `预计 ${job.expectedOutputCount ?? count} 张，完成后在此勾选入库`
                : job.errorMessage?.trim() ||
                  '可调整描述后重新生成'}
            </p>
            {jobRunning ? (
              <div
                className={styles.generateProgress}
                role="progressbar"
                aria-valuenow={Math.round(job.progress ?? 0)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <span
                  className={styles.generateProgressBar}
                  style={{
                    width: `${Math.min(100, Math.max(0, job.progress ?? 8))}%`,
                  }}
                />
              </div>
            ) : null}
          </div>
        ) : (
          <>
            <div className={styles.outputPickSummary}>
              <div className={styles.outputPickSlot}>
                <span className={styles.outputPickLabel}>身份</span>
                {identityOut ? (
                  <SignedMediaImg
                    className={styles.outputPickThumb}
                    objectKey={
                      identityOut.thumbObjectKey ?? identityOut.objectKey
                    }
                    src={outputThumb(identityOut)}
                    alt=""
                    fallback={<span className={styles.outputPickGhost} />}
                  />
                ) : (
                  <span className={styles.outputPickGhost}>未选</span>
                )}
              </div>
              <div className={styles.outputPickSlot}>
                <span className={styles.outputPickLabel}>全身</span>
                {fullbodyOut ? (
                  <SignedMediaImg
                    className={styles.outputPickThumb}
                    objectKey={
                      fullbodyOut.thumbObjectKey ?? fullbodyOut.objectKey
                    }
                    src={outputThumb(fullbodyOut)}
                    alt=""
                    fallback={<span className={styles.outputPickGhost} />}
                  />
                ) : (
                  <span className={styles.outputPickGhost}>未选</span>
                )}
              </div>
            </div>

            <div className={styles.outputGrid} role="list">
              {outputs.map((out) => {
                const src = outputThumb(out)
                const isIdentity = identityOutId === out.id
                const isFullbody = fullbodyOutId === out.id
                return (
                  <div
                    key={out.id}
                    className={cx(
                      styles.outputTile,
                      (isIdentity || isFullbody) && styles.outputTileOn,
                    )}
                    role="listitem"
                  >
                    <SignedMediaImg
                      className={styles.outputImg}
                      objectKey={out.thumbObjectKey ?? out.objectKey}
                      src={src}
                      alt="生成图"
                      fallback={<span className={styles.outputFallback} />}
                    />
                    <div className={styles.outputActions}>
                      <button
                        type="button"
                        className={cx(
                          styles.outputRoleBtn,
                          isIdentity && styles.outputRoleBtnOn,
                        )}
                        disabled={busy}
                        aria-pressed={isIdentity}
                        onClick={() => setIdentityOutId(out.id)}
                      >
                        身份
                      </button>
                      <button
                        type="button"
                        className={cx(
                          styles.outputRoleBtn,
                          isFullbody && styles.outputRoleBtnOn,
                        )}
                        disabled={busy}
                        aria-pressed={isFullbody}
                        onClick={() => setFullbodyOutId(out.id)}
                      >
                        全身
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
            <p className={styles.generatePickHint}>
              同一张可同时作为身份与全身；选齐后点底部「用所选创建模特」
            </p>
          </>
        )}
      </aside>
    </div>
  )
}
