import { MODEL_WHITE_ROUND_MAX, modelWhiteSlotsForRounds } from '@vertexidea/shared'
import type { Redis } from 'ioredis'
import { bullCustomJobId } from '../jobs/bull-custom-id.js'
import type { QueuePresence } from '../jobs/inflight.js'
import type { ModelWhiteStill } from './prompts/model-white.js'
import type { WhiteBgDossier } from './prompts/white-bg.js'

const DOSSIER_TTL_SEC = 24 * 60 * 60

/**
 * Queue ids from the fixed pose library. Used only to cancel leftovers
 * already sitting in the queue. New jobs never enqueue these.
 */
const LEGACY_MODEL_WHITE_QUEUE_IDS = [
  'P1-1',
  'P1-2',
  'P1-3',
  'P1-4',
  'P2-1',
  'P2-2',
  'P2-3',
  'P2-4',
] as const

export type ModelWhitePrepared = {
  dossier: WhiteBgDossier
  refs: string[]
  stills: ModelWhiteStill[]
}

/** Every slot a live or leftover model-white child might still be using. */
export function modelWhiteCancelPoseIds(): string[] {
  return [
    ...modelWhiteSlotsForRounds(MODEL_WHITE_ROUND_MAX),
    ...LEGACY_MODEL_WHITE_QUEUE_IDS,
  ]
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
    !Array.isArray(record.stills) ||
    record.stills.length === 0
  ) {
    return null
  }
  const stills = record.stills.filter(
    (still): still is ModelWhiteStill =>
      Boolean(still) &&
      typeof still === 'object' &&
      typeof still.id === 'string' &&
      still.id.trim().length > 0 &&
      typeof still.poseName === 'string' &&
      still.poseName.trim().length > 0 &&
      typeof still.prompt === 'string' &&
      still.prompt.trim().length > 0,
  )
  if (stills.length !== record.stills.length) return null
  return {
    dossier,
    refs: record.refs.filter((url): url is string => typeof url === 'string'),
    stills,
  }
}

export async function deleteModelWhitePrepared(
  redis: Pick<Redis, 'del'>,
  jobId: string,
): Promise<void> {
  await redis.del(modelWhiteDossierKey(jobId))
}
