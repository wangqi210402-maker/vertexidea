import {
  isModelWhitePoseId,
  type ModelWhitePoseId,
} from '@vertexidea/shared'
import type { Redis } from 'ioredis'
import { bullCustomJobId } from '../jobs/bull-custom-id.js'
import type { QueuePresence } from '../jobs/inflight.js'
import type { WhiteBgDossier } from './prompts/white-bg.js'

const DOSSIER_TTL_SEC = 24 * 60 * 60

export type ModelWhitePrepared = {
  dossier: WhiteBgDossier
  refs: string[]
  poses: ModelWhitePoseId[]
  /** Shared outfit text when the job has no garment image. */
  wardrobe?: string
}

type RedisDossier = Pick<Redis, 'get' | 'set' | 'del'>

export function modelWhiteDossierKey(jobId: string): string {
  return `modelwhite:dossier:${jobId}`
}

export function modelWhitePoseBullId(jobId: string, pose: string): string {
  return bullCustomJobId(jobId, 'model-white', pose)
}

/**
 * Lookup / remove only. New id first, then the colon form that may still sit
 * in the queue across a deploy. Never pass these to `queue.add`.
 */
export function modelWhitePoseBullIdCandidates(
  jobId: string,
  pose: string,
): string[] {
  const next = modelWhitePoseBullId(jobId, pose)
  const legacy = `${jobId}:model-white:${pose}`
  return next === legacy ? [next] : [next, legacy]
}

export function modelWhiteFanoutPresence(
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

export async function saveModelWhitePrepared(
  redis: RedisDossier,
  jobId: string,
  prepared: ModelWhitePrepared,
): Promise<void> {
  await redis.set(
    modelWhiteDossierKey(jobId),
    JSON.stringify(prepared),
    'EX',
    DOSSIER_TTL_SEC,
  )
}

export async function loadModelWhitePrepared(
  redis: Pick<Redis, 'get'>,
  jobId: string,
): Promise<ModelWhitePrepared | null> {
  const raw = await redis.get(modelWhiteDossierKey(jobId))
  if (!raw) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const record = parsed as Partial<ModelWhitePrepared>
  const dossier = record.dossier
  if (
    !dossier ||
    typeof dossier.primaryIndex !== 'number' ||
    typeof dossier.colorHex !== 'string' ||
    typeof dossier.colorName !== 'string' ||
    typeof dossier.material !== 'string' ||
    typeof dossier.structure !== 'string' ||
    !Array.isArray(record.refs) ||
    !Array.isArray(record.poses) ||
    !record.poses.every((pose) => typeof pose === 'string' && isModelWhitePoseId(pose))
  ) {
    return null
  }
  const wardrobe =
    typeof record.wardrobe === 'string' && record.wardrobe.trim()
      ? record.wardrobe
      : undefined
  return {
    dossier,
    refs: record.refs.filter((url): url is string => typeof url === 'string'),
    poses: record.poses.filter((pose): pose is ModelWhitePoseId =>
      typeof pose === 'string' && isModelWhitePoseId(pose),
    ),
    wardrobe,
  }
}

export async function deleteModelWhitePrepared(
  redis: Pick<Redis, 'del'>,
  jobId: string,
): Promise<void> {
  await redis.del(modelWhiteDossierKey(jobId))
}
