import { eq } from 'drizzle-orm'
import { replicaPackets, type ReplicaPacketRow } from '@vertexidea/db'
import type { Db } from '../../infra/pg.js'

/** Wizard phase stored on replica_packets.state. */
export const PACKET_PHASES = [
  'imported',
  'learning',
  'learned',
  'product_ready',
  'generating',
  'reviewing',
  'packing',
  'packed',
  'failed',
] as const

export type PacketPhase = (typeof PACKET_PHASES)[number]

export type PacketPhaseEvent =
  | 'CREATED'
  | 'FILES_COMMITTED'
  | 'PRODUCT_SAVED'
  | 'GENERATION_STARTED'
  | 'EXPORT_FINISHED'

export type PacketJobSnapshot = {
  status: string
  errorMessage?: string | null
}

const PHASE_SET = new Set<string>(PACKET_PHASES)

/** Still working. Partial batches have not finished either. */
const ACTIVE_JOB = new Set(['queued', 'running', 'partial'])
/** A finished image exists, so the packet can be packed. */
const SUCCESS_JOB = new Set(['succeeded', 'archived'])
const FAILED_JOB = new Set(['failed', 'cancelled'])

/** Saving the product may enter product_ready only before generation. */
const PRODUCT_SAVE_FROM = new Set<PacketPhase>(['imported', 'learning', 'learned', 'failed'])

const EXPORTABLE = new Set<PacketPhase>(['reviewing', 'packing', 'packed'])

export const PACKET_EXPORT_REFUSAL = '生成还没完成，不能打包'

export function asPacketPhase(state: string): PacketPhase {
  return PHASE_SET.has(state) ? (state as PacketPhase) : 'imported'
}

export function createdPacketPhase(): PacketPhase {
  return applyPacketEvent('imported', 'CREATED')
}

/**
 * Phase after one explicit edit. Observation of jobs is separate:
 * a later save must not walk a finished packet backwards.
 */
export function applyPacketEvent(stored: string, event: PacketPhaseEvent): PacketPhase {
  const state = asPacketPhase(stored)
  switch (event) {
    case 'CREATED':
      return 'imported'
    case 'FILES_COMMITTED':
      return 'learned'
    case 'PRODUCT_SAVED':
      return PRODUCT_SAVE_FROM.has(state) ? 'product_ready' : state
    case 'GENERATION_STARTED':
      return 'generating'
    case 'EXPORT_FINISHED':
      return EXPORTABLE.has(state) ? 'packed' : state
    default: {
      const unreachable: never = event
      return unreachable
    }
  }
}

/**
 * Phase implied by the jobs currently linked to the packet.
 * Packing and packed stay put until a new job is actually running.
 * A declared generation with no jobs falls back to product_ready.
 */
export function settlePacketPhase(stored: string, jobs: PacketJobSnapshot[]): PacketPhase {
  const state = asPacketPhase(stored)
  if (jobs.some((job) => ACTIVE_JOB.has(job.status))) return 'generating'
  if (state === 'packing' || state === 'packed') return state
  if (jobs.some((job) => SUCCESS_JOB.has(job.status))) return 'reviewing'
  if (jobs.length > 0 && jobs.every((job) => FAILED_JOB.has(job.status))) return 'failed'
  if (state === 'generating') return 'product_ready'
  return state
}

export function phaseError(
  phase: PacketPhase,
  jobs: PacketJobSnapshot[],
  previous: string | null,
): string | null {
  if (phase !== 'failed') return null
  const fromJob = jobs.find((job) => job.errorMessage)?.errorMessage ?? null
  return fromJob || previous || '生成失败'
}

export function packetExportRefusal(state: string): string | null {
  return EXPORTABLE.has(asPacketPhase(state)) ? null : PACKET_EXPORT_REFUSAL
}

/** The only update that writes replica_packets.state. */
export async function savePacketPhase(
  db: Db,
  packetId: string,
  state: PacketPhase,
  errorMessage: string | null,
  extra?: { export?: ReplicaPacketRow['export'] },
): Promise<void> {
  await db
    .update(replicaPackets)
    .set({
      state,
      errorMessage,
      updatedAt: new Date(),
      ...extra,
    })
    .where(eq(replicaPackets.id, packetId))
}

export async function transitionPacket(
  db: Db,
  packet: { id: string; state: string; errorMessage: string | null },
  event: PacketPhaseEvent,
): Promise<PacketPhase> {
  const next = applyPacketEvent(packet.state, event)
  const errorMessage = next === 'failed' ? packet.errorMessage : null
  if (next === packet.state && errorMessage === packet.errorMessage) return next
  await savePacketPhase(db, packet.id, next, errorMessage)
  return next
}
