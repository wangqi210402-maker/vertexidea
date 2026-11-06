import { eq, and, desc } from 'drizzle-orm'
import { notifications } from '@vertexidea/db'
import type {
  MarkNotificationsReadRequest,
  MarkNotificationsReadResult,
  Notification,
  Page,
} from '@vertexidea/shared'
import { markNotificationsRead } from '@vertexidea/shared/algo/server'
import type { Db } from '../../infra/pg.js'
import { newId } from '../../infra/ids.js'
import type { AuthContext } from '../identity/auth-service.js'

export class NotificationService {
  constructor(private readonly db: Db) {}

  async list(
    auth: AuthContext,
    query: { page?: number; pageSize?: number },
  ): Promise<Page<Notification>> {
    const page = Math.max(1, query.page ?? 1)
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 20))
    const rows = await this.db
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.orgId, auth.orgId),
          eq(notifications.userId, auth.userId),
        ),
      )
      .orderBy(desc(notifications.createdAt))

    const total = rows.length
    const slice = rows.slice((page - 1) * pageSize, page * pageSize)
    return {
      items: slice.map(toDto),
      page,
      pageSize,
      total,
      nextCursor: null,
    }
  }

  async markRead(
    auth: AuthContext,
    body: MarkNotificationsReadRequest,
  ): Promise<MarkNotificationsReadResult> {
    const rows = await this.db
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.orgId, auth.orgId),
          eq(notifications.userId, auth.userId),
        ),
      )

    const list = rows.map(toDto)
    const { result } = markNotificationsRead(list, body)
    const now = new Date()
    for (const id of result.updatedIds) {
      await this.db
        .update(notifications)
        .set({ read: true, readAt: now })
        .where(eq(notifications.id, id))
    }
    return result
  }

  async createSystem(
    auth: AuthContext,
    input: {
      kind?: Notification['kind']
      title: string
      body: string
      href?: string | null
      jobId?: string | null
    },
  ): Promise<Notification> {
    const id = newId('ntf')
    const now = new Date()
    await this.db.insert(notifications).values({
      id,
      orgId: auth.orgId,
      userId: auth.userId,
      kind: input.kind ?? 'system',
      title: input.title,
      body: input.body,
      read: false,
      href: input.href ?? null,
      jobId: input.jobId ?? null,
      createdAt: now,
    })
    return {
      id,
      kind: input.kind ?? 'system',
      title: input.title,
      body: input.body,
      read: false,
      createdAt: now.toISOString(),
      href: input.href ?? null,
      jobId: input.jobId ?? null,
    }
  }
}

function toDto(row: typeof notifications.$inferSelect): Notification {
  return {
    id: row.id,
    kind: row.kind as Notification['kind'],
    title: row.title,
    body: row.body,
    read: row.read,
    createdAt: row.createdAt.toISOString(),
    href: row.href,
    jobId: row.jobId,
  }
}
