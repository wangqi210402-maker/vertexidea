import { jobStatusLabelZh, type JobStatus } from '@vertexidea/shared'

const STATUSES = new Set<string>([
  'queued',
  'running',
  'partial',
  'succeeded',
  'failed',
  'cancelled',
  'archived',
])

export function liveStatusLabel(status: string): string {
  if (STATUSES.has(status)) return jobStatusLabelZh(status as JobStatus)
  return status
}

export function liveStatusTone(
  status: string,
): 'ok' | 'warn' | 'danger' | 'accent' | 'neutral' {
  if (status === 'succeeded') return 'ok'
  if (status === 'failed' || status === 'cancelled') return 'danger'
  if (status === 'running' || status === 'partial') return 'accent'
  if (status === 'queued') return 'warn'
  return 'neutral'
}

export function taskRoleLabel(
  role: string,
  parentId?: string | null,
  unitIndex?: number | null,
): string {
  if (role === 'batch') return '批次'
  if (parentId) {
    if (unitIndex == null) return '批次中的一张'
    return `批次第 ${unitIndex + 1} 张`
  }
  return '单任务'
}

export function formatElapsed(ms: number | null): string {
  if (ms == null || !Number.isFinite(ms)) return '—'
  const sec = Math.max(0, Math.round(ms / 1000))
  if (sec < 60) return `${sec} 秒`
  const min = Math.floor(sec / 60)
  const rem = sec % 60
  if (min < 60) return rem === 0 ? `${min} 分` : `${min} 分 ${rem} 秒`
  const hours = Math.floor(min / 60)
  return `${hours} 小时 ${min % 60} 分`
}

const OPEN_STATUSES = new Set(['queued', 'running', 'partial'])

/** Open jobs count through now. Finished jobs count through their last update. */
export function jobSpan(
  createdAt: string,
  updatedAt: string,
  status: string,
  now = Date.now(),
): string {
  const start = Date.parse(createdAt)
  if (!Number.isFinite(start)) return '—'
  const end = OPEN_STATUSES.has(status) ? now : Date.parse(updatedAt)
  if (!Number.isFinite(end)) return '—'
  return formatElapsed(end - start)
}
