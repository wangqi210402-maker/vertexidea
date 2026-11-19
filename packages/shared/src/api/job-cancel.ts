/**
 * Task-center stop. The server decides whether upstream has been called.
 * The client only displays the confirm step when the server asks for it.
 */

export type CancelJobRequest = {
  /** User chose 停止 after upstream had already been called. */
  forfeit?: boolean
}

export type CancelJobResult = {
  outcome: 'cancelled' | 'confirm_required'
  /** True when the unused reserve was released. */
  refunded: boolean
}

/** Statuses a task-center card can still stop. */
export const CANCELLABLE_JOB_STATUSES = ['queued', 'running', 'partial'] as const

export function isCancellableJobStatus(status: string): boolean {
  return (CANCELLABLE_JOB_STATUSES as readonly string[]).includes(status)
}

const NOT_UPSTREAM = new Set([
  'queued',
  'worker_claimed',
  'binding',
  'resolve_model',
  'persist_tos',
  'notified_ui',
  'finished',
  'failed',
  'stalled',
])

const UPSTREAM_STEPS = new Set([
  'reverse',
  'upstream_recognize',
  'upstream_submit',
  'upstream_poll',
  'upstream_returned',
  'upstream_generate',
  'recognition',
  'generate',
  'upscale',
  'angle_render',
  'pose_render',
  '生成中',
  '识别中',
  '超分中',
])

/** Timeline step written before or during an upstream HTTP call. */
export function timelineStepMeansUpstreamSubmitted(step: string): boolean {
  const key = step.trim().toLowerCase()
  if (!key || NOT_UPSTREAM.has(key)) return false
  if (UPSTREAM_STEPS.has(key)) return true
  if (key.startsWith('已入队')) return false
  return (
    key.includes('生成') ||
    key.includes('识别') ||
    key.includes('超分') ||
    key.includes('上游')
  )
}

export function jobHasUpstreamSubmission(args: {
  providerRefs?: ReadonlyArray<string | null | undefined>
  steps: readonly string[]
}): boolean {
  if (
    args.providerRefs?.some(
      (ref) => typeof ref === 'string' && ref.trim() !== '',
    )
  ) {
    return true
  }
  return args.steps.some((step) => timelineStepMeansUpstreamSubmitted(step))
}

const SETTLED_UNIT = new Set(['succeeded', 'archived', 'failed', 'cancelled'])

/**
 * Points still sitting in the Redis reserve.
 * A batch parent reserved the total once; finished units already committed or released their share.
 */
export function uncommittedReserve(args: {
  role: string
  costPoints: number
  units?: ReadonlyArray<{ status: string; costPoints: number }>
}): number {
  const cost = Math.max(0, Math.floor(args.costPoints))
  if (args.role !== 'batch') return cost
  const settled = (args.units ?? []).reduce((sum, unit) => {
    if (!SETTLED_UNIT.has(unit.status)) return sum
    return sum + Math.max(0, Math.floor(unit.costPoints))
  }, 0)
  return Math.max(0, cost - settled)
}
