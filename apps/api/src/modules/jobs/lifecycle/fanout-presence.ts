import {
  parseBuyerShowJobInput,
  parseModelStudioJobInput,
  parseModelWhiteJobInput,
  parseWhiteBgJobInput,
  buyerShowShotIds,
  modelWhiteSlotsForRounds,
  whiteBgDeliverySlots,
} from '@vertexidea/shared'
import { bullCustomJobId } from '../bull-custom-id.js'
import { buyerShowShotBullIdCandidates } from '../../generation/buyer-show-fanout.js'
import { modelStudioStillBullIdCandidates } from '../../generation/model-studio-fanout.js'
import { modelWhitePoseBullIdCandidates } from '../../generation/model-white-fanout.js'
import { whiteBgAngleBullIdCandidates } from '../../generation/white-bg-fanout.js'
import type { QueuePresence } from './types.js'

/**
 * A finished dispatch message is not a dead worker while any still message
 * still exists. Completed children stay "active" so the product job is not
 * settled until the row itself is terminal.
 * No child records → null, and the parent message decides.
 */
export function overlayFanoutPresence(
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
  if (inflight) return inflight
  if (live.every((state) => state === 'failed')) return 'failed'
  return 'active'
}

/**
 * A finished dispatch message is not a dead worker.
 * Child records win. With none yet, keep the product job open until this
 * grace passes — the still messages are added in the same turn the dispatch
 * message completes, and a reconciler tick can see the two states apart.
 */
export const FANOUT_DISPATCH_GRACE_MS = 120_000

const FANOUT_FEATURES = new Set([
  'model-studio',
  'white-bg',
  'model-white',
  'buyer-show',
])

/**
 * Fan-out dispatch must not use the product job id. A reconciler that only
 * looks at that id treats a finished dispatch message as a dead worker.
 */
export function fanoutDispatchBullId(
  jobId: string,
  feature: string,
): string | null {
  if (!FANOUT_FEATURES.has(feature)) return null
  return bullCustomJobId(jobId, feature, 'dispatch')
}

export function resolveFanoutPresence(args: {
  child: QueuePresence | null
  parent: QueuePresence
  parentFinishedAgeMs: number | null
  graceMs?: number
}): QueuePresence {
  if (args.child) return args.child
  const grace = args.graceMs ?? FANOUT_DISPATCH_GRACE_MS
  if (args.parent === 'completed' || args.parent === 'failed') {
    const age = args.parentFinishedAgeMs
    if (age == null || age < grace) return 'active'
  }
  return args.parent
}

/** Child bull ids implied by the durable job row. Empty when this feature does not fan out. */
export function fanoutChildIdGroups(
  feature: string,
  jobId: string,
  input: unknown,
): string[][] {
  try {
    if (feature === 'model-studio') {
      const count = parseModelStudioJobInput(input).count
      return Array.from({ length: count }, (_, index) =>
        modelStudioStillBullIdCandidates(jobId, index),
      )
    }
    if (feature === 'white-bg') {
      const parsed = parseWhiteBgJobInput(input)
      return whiteBgDeliverySlots(parsed.angles, parsed.rounds).map((slot) =>
        whiteBgAngleBullIdCandidates(jobId, slot.angle, slot.round),
      )
    }
    if (feature === 'model-white') {
      const parsed = parseModelWhiteJobInput(input)
      return modelWhiteSlotsForRounds(parsed.rounds).map((pose) =>
        modelWhitePoseBullIdCandidates(jobId, pose),
      )
    }
    if (feature === 'buyer-show') {
      const parsed = parseBuyerShowJobInput(input)
      return buyerShowShotIds(parsed.count).map((shot) =>
        buyerShowShotBullIdCandidates(jobId, shot),
      )
    }
  } catch {
    return []
  }
  return []
}
