import { and, count, gte, inArray, sql } from 'drizzle-orm'
import { jobs, pointsLedger, users } from '@vertexidea/db'
import type { AdminOverview } from '@vertexidea/shared'
import type { Db } from '../../infra/pg.js'

const FINISHED = ['succeeded', 'failed', 'cancelled'] as const

/** Shanghai calendar day containing `now`, and the instant that day started. */
export function shanghaiToday(now = new Date()): { day: string; start: Date } {
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
  return { day, start: new Date(`${day}T00:00:00+08:00`) }
}

function asCount(value: unknown): number {
  const n = Number(value ?? 0)
  return Number.isFinite(n) ? n : 0
}

export async function collectAdminOverview(
  db: Db,
  now = new Date(),
): Promise<AdminOverview> {
  const { day, start } = shanghaiToday(now)

  const [usersTotal] = await db.select({ c: count() }).from(users)
  const [usersToday] = await db
    .select({ c: count() })
    .from(users)
    .where(gte(users.createdAt, start))
  const [jobsOpen] = await db
    .select({ c: count() })
    .from(jobs)
    .where(inArray(jobs.status, ['queued', 'running', 'partial']))

  const finished = await db
    .select({ status: jobs.status, c: count() })
    .from(jobs)
    .where(
      and(
        gte(jobs.updatedAt, start),
        inArray(jobs.status, [...FINISHED]),
        sql`${jobs.role} = 'unit'`,
      ),
    )
    .groupBy(jobs.status)

  const byStatus = new Map(finished.map((row) => [row.status, asCount(row.c)]))

  const [points] = await db
    .select({
      recharge: sql<string>`coalesce(sum(case when ${pointsLedger.delta} > 0 and (${pointsLedger.category} = '充值' or ${pointsLedger.reason} in ('微信充值', '支付宝充值')) then ${pointsLedger.delta} else 0 end), 0)`,
      spent: sql<string>`coalesce(sum(case when ${pointsLedger.delta} < 0 and ${pointsLedger.category} <> '运营调整' then -${pointsLedger.delta} else 0 end), 0)`,
    })
    .from(pointsLedger)
    .where(gte(pointsLedger.createdAt, start))

  return {
    day,
    usersTotal: asCount(usersTotal?.c),
    usersToday: asCount(usersToday?.c),
    jobsSucceededToday: byStatus.get('succeeded') ?? 0,
    jobsFailedToday: byStatus.get('failed') ?? 0,
    jobsCancelledToday: byStatus.get('cancelled') ?? 0,
    jobsOpen: asCount(jobsOpen?.c),
    rechargePointsToday: asCount(points?.recharge),
    spentPointsToday: asCount(points?.spent),
  }
}
