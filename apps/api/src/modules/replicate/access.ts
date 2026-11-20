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

const ACTIVE_JOB = new Set(['queued', 'running'])

/** When every queued still has finished, unlock the next wizard step. */
export async function reconcilePacket(
  db: Db,
  packet: ReplicaPacketRow,
  files: ReplicaPacketFileRow[],
): Promise<ReplicaPacketRow> {
  if (packet.state !== 'generating') return packet
  const jobIds = files.flatMap((file) => (file.jobId ? [file.jobId] : []))
  if (!jobIds.length) return packet
  const rows = await db
    .select({
      id: jobs.id,
      status: jobs.status,
      errorMessage: jobs.errorMessage,
    })
    .from(jobs)
    .where(and(eq(jobs.orgId, packet.orgId), inArray(jobs.id, jobIds)))
  const mine = rows
  if (!mine.length || mine.some((row) => ACTIVE_JOB.has(row.status))) {
    return packet
  }
  const failed = mine.filter(
    (row) => row.status === 'failed' || row.status === 'cancelled',
  )
  const next = failed.length === mine.length ? 'failed' : 'reviewing'
  const errorMessage =
    next === 'failed' ? (failed[0]?.errorMessage ?? '生成失败') : null
  const [updated] = await db
    .update(replicaPackets)
    .set({ state: next, errorMessage, updatedAt: new Date() })
    .where(eq(replicaPackets.id, packet.id))
    .returning()
  return updated ?? { ...packet, state: next, errorMessage }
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
