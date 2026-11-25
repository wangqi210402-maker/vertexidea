import type { Redis } from 'ioredis'
import { bullCustomJobId } from '../jobs/bull-custom-id.js'
import type { QueuePresence } from '../jobs/inflight.js'
import type {
  BuyerShowDossier,
  BuyerShowShotPrompt,
} from './prompts/buyer-show.js'

const DOSSIER_TTL_SEC = 24 * 60 * 60

export type BuyerShowPrepared = {
  dossier: BuyerShowDossier
  refs: string[]
  /** Present only for jobs recognized before prompts were written per shot. */
  shots?: BuyerShowShotPrompt[]
}

type RedisDossier = Pick<Redis, 'get' | 'set' | 'del'>

export function buyerShowDossierKey(jobId: string): string {
  return `buyershow:dossier:${jobId}`
}

export function buyerShowShotBullId(jobId: string, shot: string): string {
  return bullCustomJobId(jobId, 'buyer-show', shot)
}

/**
 * Lookup / remove only. New id first, then the colon form that may still sit
 * in the queue across a deploy. Never pass these to `queue.add`.
 */
export function buyerShowShotBullIdCandidates(
  jobId: string,
  shot: string,
): string[] {
  const next = buyerShowShotBullId(jobId, shot)
  const legacy = `${jobId}:buyer-show:${shot}`
  return next === legacy ? [next] : [next, legacy]
}

export function buyerShowFanoutPresence(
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

export async function saveBuyerShowPrepared(
  redis: RedisDossier,
  jobId: string,
  prepared: BuyerShowPrepared,
): Promise<void> {
  await redis.set(
    buyerShowDossierKey(jobId),
    JSON.stringify(prepared),
    'EX',
    DOSSIER_TTL_SEC,
  )
}

export async function loadBuyerShowPrepared(
  redis: Pick<Redis, 'get'>,
  jobId: string,
): Promise<BuyerShowPrepared | null> {
  const raw = await redis.get(buyerShowDossierKey(jobId))
  if (!raw) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
  const record = parsed as Partial<BuyerShowPrepared> & {
    dossier?: Partial<BuyerShowDossier>
  }
  const dossier = record.dossier
  if (
    !dossier ||
    typeof dossier.primaryIndex !== 'number' ||
    typeof dossier.colorHex !== 'string' ||
    typeof dossier.colorName !== 'string' ||
    typeof dossier.material !== 'string' ||
    typeof dossier.structure !== 'string' ||
    !Array.isArray(record.refs)
  ) {
    return null
  }
  const shotsRaw = record.shots
  let shots: BuyerShowShotPrompt[] | undefined
  if (shotsRaw != null) {
    if (!Array.isArray(shotsRaw)) return null
    const parsedShots = shotsRaw.filter(
      (shot): shot is BuyerShowShotPrompt =>
        Boolean(shot) &&
        typeof shot === 'object' &&
        typeof shot.id === 'string' &&
        shot.id.trim().length > 0 &&
        typeof shot.prompt === 'string' &&
        shot.prompt.trim().length > 0,
    )
    if (parsedShots.length !== shotsRaw.length) return null
    shots = parsedShots
  }
  return {
    dossier: {
      primaryIndex: dossier.primaryIndex,
      colorHex: dossier.colorHex,
      colorName: dossier.colorName,
      material: dossier.material,
      structure: dossier.structure,
      reading: typeof dossier.reading === 'string' ? dossier.reading.trim() : '',
    },
    refs: record.refs.filter((url): url is string => typeof url === 'string' && url.length > 0),
    ...(shots ? { shots } : {}),
  }
}

export async function deleteBuyerShowPrepared(
  redis: Pick<Redis, 'del'>,
  jobId: string,
): Promise<void> {
  await redis.del(buyerShowDossierKey(jobId))
}
