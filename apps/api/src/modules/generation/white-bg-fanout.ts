import { isWhiteBgAngleId, type WhiteBgAngleId } from '@vertexidea/shared'
import type { Redis } from 'ioredis'
import { bullCustomJobId } from '../jobs/bull-custom-id.js'
import type { QueuePresence } from '../jobs/inflight.js'
import type { WhiteBgDossier } from './prompts/white-bg.js'

const DOSSIER_TTL_SEC = 24 * 60 * 60

export type WhiteBgPrepared = {
  dossier: WhiteBgDossier
  refs: string[]
  angles: WhiteBgAngleId[]
  /** 1–4; missing on legacy dossiers → treat as 1. */
  rounds: number
}

type RedisDossier = Pick<Redis, 'get' | 'set' | 'del'>

export function whiteBgDossierKey(jobId: string): string {
  return `whitebg:dossier:${jobId}`
}

export function whiteBgAngleBullId(
  jobId: string,
  angle: string,
  round = 1,
): string {
  const r = Number.isFinite(round) && round >= 1 ? Math.trunc(round) : 1
  return bullCustomJobId(jobId, 'white-bg', angle, `r${r}`)
}

/**
 * Lookup / remove only. New id first, then pre-`__` colon forms that may still
 * sit in the queue across a deploy. Never pass these to `queue.add`.
 */
export function whiteBgAngleBullIdCandidates(
  jobId: string,
  angle: string,
  round = 1,
): string[] {
  const r = Number.isFinite(round) && round >= 1 ? Math.trunc(round) : 1
  const next = whiteBgAngleBullId(jobId, angle, r)
  const legacyRound = `${jobId}:white-bg:${angle}:r${r}`
  const legacyAngle = `${jobId}:white-bg:${angle}`
  return [...new Set([next, legacyRound, legacyAngle])]
}

/**
 * A completed recognition message must not settle the parent while angle
 * messages still exist. Any stored child keeps the parent in flight.
 */
export function whiteBgFanoutPresence(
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

export async function saveWhiteBgPrepared(
  redis: RedisDossier,
  jobId: string,
  prepared: WhiteBgPrepared,
): Promise<void> {
  await redis.set(
    whiteBgDossierKey(jobId),
    JSON.stringify(prepared),
    'EX',
    DOSSIER_TTL_SEC,
  )
}

export async function loadWhiteBgPrepared(
  redis: Pick<Redis, 'get'>,
  jobId: string,
): Promise<WhiteBgPrepared | null> {
  const raw = await redis.get(whiteBgDossierKey(jobId))
  if (!raw) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const record = parsed as Partial<WhiteBgPrepared>
  const dossier = record.dossier
  if (
    !dossier ||
    typeof dossier.primaryIndex !== 'number' ||
    typeof dossier.colorHex !== 'string' ||
    typeof dossier.colorName !== 'string' ||
    typeof dossier.material !== 'string' ||
    typeof dossier.structure !== 'string' ||
    !Array.isArray(record.refs) ||
    !Array.isArray(record.angles)
  ) {
    return null
  }
  const roundsRaw = record.rounds
  const rounds =
    typeof roundsRaw === 'number' &&
    Number.isInteger(roundsRaw) &&
    roundsRaw >= 1
      ? roundsRaw
      : 1
  return {
    dossier,
    refs: record.refs.filter((url): url is string => typeof url === 'string'),
    angles: record.angles.filter((id): id is WhiteBgAngleId =>
      typeof id === 'string' && isWhiteBgAngleId(id),
    ),
    rounds,
  }
}

export async function deleteWhiteBgPrepared(
  redis: Pick<Redis, 'del'>,
  jobId: string,
): Promise<void> {
  await redis.del(whiteBgDossierKey(jobId))
}
