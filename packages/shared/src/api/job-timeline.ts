/**
 * Durable job execution timeline — admin oversight authority.
 * Product SSE stays progress-only; steps live here.
 */

export const JobTimelinePhase = {
  Started: 'started',
  Succeeded: 'succeeded',
  Failed: 'failed',
} as const

export type JobTimelinePhase =
  (typeof JobTimelinePhase)[keyof typeof JobTimelinePhase]

/** Shared + pipeline steps. Unknown strings remain valid for forward compat. */
export const JobTimelineStep = {
  Queued: 'queued',
  WorkerClaimed: 'worker_claimed',
  Binding: 'binding',
  ResolveModel: 'resolve_model',
  Reverse: 'reverse',
  UpstreamRecognize: 'upstream_recognize',
  UpstreamSubmit: 'upstream_submit',
  UpstreamPoll: 'upstream_poll',
  UpstreamReturned: 'upstream_returned',
  UpstreamGenerate: 'upstream_generate',
  PersistTos: 'persist_tos',
  NotifiedUi: 'notified_ui',
  Finished: 'finished',
  Failed: 'failed',
  Stalled: 'stalled',
  Recognition: 'recognition',
  Generate: 'generate',
  Upscale: 'upscale',
  AngleRender: 'angle_render',
  PoseRender: 'pose_render',
} as const

export type JobTimelineStep =
  | (typeof JobTimelineStep)[keyof typeof JobTimelineStep]
  | (string & {})

export type JobTimelineEvent = {
  id: string
  jobId: string
  seq: number
  at: string
  step: JobTimelineStep
  phase: JobTimelinePhase
  channelId?: string | null
  modelKey?: string | null
  message?: string | null
  detail?: Record<string, unknown> | null
  /** True when the event was synthesized from durable job row (pre-feature jobs). */
  synthetic?: boolean
}

const STEP_LABEL_ZH: Record<string, string> = {
  queued: '任务进入队列',
  worker_claimed: 'Worker 领取任务',
  binding: '绑定参考素材',
  resolve_model: '解析视频模型',
  reverse: '提交上游反推',
  upstream_recognize: '提交上游识图',
  recognition: '提交上游识图',
  upstream_submit: '提交上游任务',
  upstream_poll: '等待上游返回',
  upstream_returned: '上游已返回',
  upstream_generate: '提交上游生图/生视频',
  generate: '提交上游生成',
  upscale: '提交上游超分',
  angle_render: '渲染白底角度',
  pose_render: '渲染模特姿势',
  persist_tos: '写入对象存储',
  notified_ui: '已推送用户界面',
  finished: '结束',
  failed: '失败',
  stalled: '任务失联（stall）',
}

export function jobTimelineStepLabelZh(step: string): string {
  return STEP_LABEL_ZH[step] ?? step
}

/** Map pipeline `onEvent.message` strings onto timeline steps. */
export function timelineStepFromPipelineMessage(
  message: string | undefined | null,
): JobTimelineStep | null {
  if (!message) return null
  const key = message.trim().toLowerCase()
  switch (key) {
    case 'binding':
      return JobTimelineStep.Binding
    case 'resolve-model':
    case 'resolve_model':
      return JobTimelineStep.ResolveModel
    case 'reverse':
      return JobTimelineStep.Reverse
    case 'recognition':
      return JobTimelineStep.Recognition
    case 'generate':
      return JobTimelineStep.Generate
    case 'upscale':
      return JobTimelineStep.Upscale
    case 'submitting':
      return JobTimelineStep.UpstreamSubmit
    case 'polling':
      return JobTimelineStep.UpstreamPoll
    default:
      if (key.startsWith('angle')) return JobTimelineStep.AngleRender
      if (key.startsWith('pose')) return JobTimelineStep.PoseRender
      if (
        key.includes('反推') ||
        key === '读取参考视频' ||
        key === '提示词已写好'
      ) {
        return JobTimelineStep.Reverse
      }
      return key
  }
}
