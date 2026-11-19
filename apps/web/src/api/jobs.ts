import {
  ApiPath,
  CONTENT_TYPE_JSON,
  type CancelJobRequest,
  type CancelJobResult,
  type CreateJobBatchRequest,
  type CreateJobRequest,
  type Job,
  type Page,
} from '@vertexidea/shared'
import { apiFetch } from './client'

export type JobListParams = {
  q?: string
  module?: string
  feature?: string
  status?: string
  page?: number
  pageSize?: number
}

export function fetchJobs(
  token: string,
  params: JobListParams = {},
): Promise<Page<Job>> {
  const search = new URLSearchParams()
  if (params.q) search.set('q', params.q)
  if (params.module) search.set('module', params.module)
  if (params.feature) search.set('feature', params.feature)
  if (params.status) search.set('status', params.status)
  if (params.page) search.set('page', String(params.page))
  if (params.pageSize) search.set('pageSize', String(params.pageSize))
  const qs = search.toString()
  return apiFetch<Page<Job>>(`${ApiPath.jobs}${qs ? `?${qs}` : ''}`, {
    method: 'GET',
    token,
  })
}

export function fetchJob(token: string, id: string): Promise<Job> {
  return apiFetch<Job>(ApiPath.job(id), { method: 'GET', token })
}

export function createJob(
  token: string,
  body: CreateJobRequest,
  idempotencyKey: string,
): Promise<Job> {
  return apiFetch<Job>(ApiPath.jobs, {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

/** One parent batch job + N unit children (server authority). */
export function createJobBatch(
  token: string,
  body: CreateJobBatchRequest,
  idempotencyKey: string,
): Promise<Job> {
  return apiFetch<Job>(ApiPath.jobsBatches, {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}

/** Stop a task. The confirm step must use a new idempotency key. */
export function cancelJob(
  token: string,
  id: string,
  body: CancelJobRequest,
  idempotencyKey: string,
): Promise<CancelJobResult> {
  return apiFetch<CancelJobResult>(ApiPath.jobCancel(id), {
    method: 'POST',
    token,
    idempotencyKey,
    headers: { 'Content-Type': CONTENT_TYPE_JSON },
    body: JSON.stringify(body),
  })
}
