import { and, asc, eq, inArray } from 'drizzle-orm'
import {
  replicaPacketFiles,
  replicaPackets,
  jobs,
  type ReplicaPacketFileRow,
  type ReplicaPacketRow,
} from '@vertexidea/db'
import type { Db } from '../../infra/pg.js'
import { AppError } from '../../http/errors.js'
import type { AuthContext } from '../identity/auth-service.js'
import { phaseError, savePacketPhase, settlePacketPhase } from './packet-phase.js'

export async function requirePacket(
  db: Db,
  auth: AuthContext,
  id: string,
): Promise<ReplicaPacketRow> {
  const packetId = id.trim()
  if (!packetId) throw AppError.validation('缺少数据包')
  const [row] = await db
    .select()
    .from(replicaPackets)
    .where(
      and(
        eq(replicaPackets.id, packetId),
        eq(replicaPackets.orgId, auth.orgId),
        eq(replicaPackets.projectId, auth.projectId),
      ),
    )
    .limit(1)
  if (!row) throw AppError.notFound('数据包不存在')
  return row
}

export async function listPacketFiles(
  db: Db,
  packetId: string,
): Promise<ReplicaPacketFileRow[]> {
  return db
    .select()
    .from(replicaPacketFiles)
    .where(eq(replicaPacketFiles.packetId, packetId))
    .orderBy(
      asc(replicaPacketFiles.sortIndex),
      asc(replicaPacketFiles.relativePath),
    )
}

/**
 * Legacy packets committed with regenerate=false for every image. When nothing is
 * selected yet and generation has not started, mark detail-role images so the
 * generate step is not blank.
 */
export async function ensureDetailRegenerateSelection(
  db: Db,
  files: ReplicaPacketFileRow[],
): Promise<ReplicaPacketFileRow[]> {
  const images = files.filter((file) => file.kind === 'image')
  if (!images.length) return files
  if (images.some((file) => file.regenerate || file.jobId)) return files
  const detailIds = images
    .filter((file) => file.role === 'detail')
    .map((file) => file.id)
  if (!detailIds.length) return files
  await db
    .update(replicaPacketFiles)
    .set({ regenerate: true })
    .where(inArray(replicaPacketFiles.id, detailIds))
  const selected = new Set(detailIds)
  return files.map((file) =>
    selected.has(file.id) ? { ...file, regenerate: true } : file,
  )
}

/** Lift or keep the phase from the jobs linked on the packet files. */
export async function reconcilePacket(
  db: Db,
  packet: ReplicaPacketRow,
  files: ReplicaPacketFileRow[],
): Promise<ReplicaPacketRow> {
  const jobIds = files.flatMap((file) => (file.jobId ? [file.jobId] : []))
  const rows = jobIds.length
    ? await db
        .select({
          id: jobs.id,
          status: jobs.status,
          errorMessage: jobs.errorMessage,
        })
        .from(jobs)
        .where(and(eq(jobs.orgId, packet.orgId), inArray(jobs.id, jobIds)))
    : []
  const snapshots = rows.map((row) => ({
    status: row.status,
    errorMessage: row.errorMessage,
  }))
  const next = settlePacketPhase(packet.state, snapshots)
  const errorMessage = phaseError(next, snapshots, packet.errorMessage)
  if (next === packet.state && errorMessage === packet.errorMessage) return packet
  await savePacketPhase(db, packet.id, next, errorMessage)
  return { ...packet, state: next, errorMessage }
}

export function parentFolder(relativePath: string): string {
  const parts = relativePath.split('/').filter(Boolean)
  if (parts.length < 2) return '（根目录）'
  return parts.slice(0, -1).join('/')
}

export function folderName(path: string): string {
  if (path === '（根目录）') return path
  return path.split('/').pop() || path
}

export function asStringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const out: Record<string, string> = {}
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'string') out[key] = item
  }
  return out
}
