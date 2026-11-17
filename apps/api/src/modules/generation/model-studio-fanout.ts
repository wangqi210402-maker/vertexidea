import type { Redis } from 'ioredis'
import { bullCustomJobId } from '../jobs/bull-custom-id.js'
import type { QueuePresence } from '../jobs/lifecycle/types.js'

const DOSSIER_TTL_SEC = 24 * 60 * 60

export type ModelStudioPreparedStill = {
  prompt: string
  label: string
  poseName: string
}

export type ModelStudioPrepared = {
  stills: ModelStudioPreparedStill[]
}

type RedisDossier = Pick<Redis, 'get' | 'set' | 'del'>

export function modelStudioDossierKey(jobId: string): string {
  return `modelstudio:dossier:${jobId}`
}

export function modelStudioStillBullId(jobId: string, index: number): string {
  return bullCustomJobId(jobId, 'model-studio', String(index))
}

/** Lookup / remove only. New id first, then the colon form. Never pass these to `queue.add`. */
export function modelStudioStillBullIdCandidates(
  jobId: string,
  index: number,
): string[] {
  const next = modelStudioStillBullId(jobId, index)
  const legacy = `${jobId}:model-studio:${index}`
  return next === legacy ? [next] : [next, legacy]
}

export function modelStudioFanoutPresence(
  childStates: readonly (QueuePresence | 'absent')[],
): QueuePresence | null {
  const live = childStates.filter((state) => state !== 'absent')
  if (live.length === 0) return null
  const inflight = live.find(
    (state) =>
      state === 'active' ||
      state === 'waiting' ||
      state === 'delayed' ||
      state === 'paused',
  )
  return inflight ?? 'active'
}

function isStill(value: unknown): value is ModelStudioPreparedStill {
  if (!value || typeof value !== 'object') return false
  const row = value as Partial<ModelStudioPreparedStill>
  return (
    typeof row.prompt === 'string' &&
    row.prompt.trim().length > 0 &&
    typeof row.label === 'string' &&
    typeof row.poseName === 'string'
  )
}

export async function saveModelStudioPrepared(
  redis: RedisDossier,
  jobId: string,
  prepared: ModelStudioPrepared,
): Promise<void> {
  await redis.set(
    modelStudioDossierKey(jobId),
    JSON.stringify(prepared),
    'EX',
    DOSSIER_TTL_SEC,
  )
}

export async function loadModelStudioPrepared(
  redis: Pick<Redis, 'get'>,
  jobId: string,
): Promise<ModelStudioPrepared | null> {
  const raw = await redis.get(modelStudioDossierKey(jobId))
  if (!raw) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const stills = (parsed as { stills?: unknown }).stills
  if (!Array.isArray(stills) || stills.length < 1 || !stills.every(isStill)) {
    return null
  }
  return { stills }
}

export async function deleteModelStudioPrepared(
  redis: Pick<Redis, 'del'>,
  jobId: string,
): Promise<void> {
  await redis.del(modelStudioDossierKey(jobId))
}
