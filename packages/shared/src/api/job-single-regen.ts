import {
  isModelWhiteSlotId,
  modelWhiteBillablePoseCount,
  modelWhiteRounds,
} from '../domain/model-white.js'
import {
  isWhiteBgAngleId,
  whiteBgBillableAngleCount,
} from '../domain/white-bg.js'
import { resolveExpectedOutputCount } from './job.js'

/** The still the user clicked. Count-based jobs do not need either field. */
export type SingleOutputRegenSlot = {
  angle?: string | null
  pose?: string | null
}

/**
 * Input for a regenerate click on one thumb.
 * A job that already produces one still is returned unchanged.
 * A group is narrowed to the clicked still so createJob bills and fans out one.
 */
export function singleOutputJobInput(args: {
  module: string
  feature: string
  input: unknown
  slot?: SingleOutputRegenSlot | null
}): unknown {
  const input = args.input
  if (!input || typeof input !== 'object' || Array.isArray(input)) return input
  const bag = input as Record<string, unknown>

  if (args.module === 'effectgen' && args.feature === 'white-bg') {
    if (whiteBgBillableAngleCount(bag) <= 1) return input
    const angle = args.slot?.angle
    if (typeof angle !== 'string' || !isWhiteBgAngleId(angle)) {
      throw new Error('请选择要重新生成的那一张')
    }
    return { ...bag, angles: [angle], count: 1, expectedOutputCount: 1 }
  }

  if (args.module === 'effectgen' && args.feature === 'model-white') {
    if (modelWhiteBillablePoseCount(bag) <= 1) return input
    const pose = args.slot?.pose
    if (
      typeof pose !== 'string' ||
      !isModelWhiteSlotId(pose, modelWhiteRounds(bag))
    ) {
      throw new Error('请选择要重新生成的那一张')
    }
    return { ...bag, onlyPose: pose }
  }

  const expected = resolveExpectedOutputCount({
    module: args.module,
    feature: args.feature,
    input: bag,
  })
  if (expected <= 1) return input
  return { ...bag, count: 1, expectedOutputCount: 1 }
}
