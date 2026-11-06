import { eq } from 'drizzle-orm'
import {
  organizations,
  projects,
  users,
  memberships,
  wallets,
  pointsLedger,
} from '@vertexidea/db'
import type { Db } from '../../infra/pg.js'
import { hashPassword } from '../identity/auth-service.js'
import { syncQuotaBalance } from '../../infra/quota.js'
import type { Redis } from 'ioredis'

/** Deterministic local seed — mirrors mock demo accounts. */
export async function seedDemoTenant(
  db: Db,
  redis: Redis,
): Promise<{ orgId: string; projectId: string; userId: string }> {
  const orgId = 'org_demo'
  const projectId = 'proj_demo'
  const userId = 'user_demo'
  const adminId = 'user_admin'

  const [existing] = await db
    .select()
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .limit(1)
  if (existing) {
    const [w] = await db
      .select()
      .from(wallets)
      .where(eq(wallets.orgId, orgId))
      .limit(1)
    await syncQuotaBalance(redis, orgId, w?.pointsBalance ?? 12800)
    return { orgId, projectId, userId }
  }

  const now = new Date()
  const planExpires = new Date(now.getTime() + 365 * 86400000)
  const demoHash = await hashPassword('demo1234')
  const adminHash = await hashPassword('admin1234')

  await db.insert(organizations).values({
    id: orgId,
    name: 'Demo Org',
    planName: 'Enterprise Annual',
    planExpiresAt: planExpires,
    concurrencyImage: 4,
    concurrencyVideo: 2,
    createdAt: now,
    updatedAt: now,
  })

  await db.insert(projects).values({
    id: projectId,
    orgId,
    name: 'Default Project',
    slug: 'default',
    status: 'active',
    createdAt: now,
    updatedAt: now,
  })

  await db.insert(users).values([
    {
      id: userId,
      email: 'demo@vertexidea.local',
      passwordHash: demoHash,
      displayName: 'Demo User',
      roleGlobal: 'user',
      phoneBound: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: adminId,
      email: 'admin@vertexidea.local',
      passwordHash: adminHash,
      displayName: 'Admin',
      roleGlobal: 'admin',
      phoneBound: false,
      createdAt: now,
      updatedAt: now,
    },
  ])

  await db.insert(memberships).values([
    {
      id: 'mem_demo',
      orgId,
      projectId,
      userId,
      role: 'owner',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'mem_admin',
      orgId,
      projectId,
      userId: adminId,
      role: 'admin',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
  ])

  const balance = 12800
  await db.insert(wallets).values({
    orgId,
    pointsBalance: balance,
    version: 0,
    updatedAt: now,
  })

  await db.insert(pointsLedger).values({
    id: 'led_seed',
    orgId,
    userId,
    delta: balance,
    balanceAfter: balance,
    category: 'credit',
    reason: 'Seed trial points',
    jobId: null,
    createdAt: now,
  })

  await syncQuotaBalance(redis, orgId, balance)
  return { orgId, projectId, userId }
}
