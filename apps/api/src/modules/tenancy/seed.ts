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
import { maskCnMobile, normalizeCnMobile } from '@vertexidea/shared'
import { hashPassword } from '../identity/auth-service.js'
import { syncQuotaBalance } from '../../infra/quota.js'
import { seedDemoTemplates } from '../catalog/templates.seed.js'
import type { Redis } from 'ioredis'

/** Local demo login — keep in sync with the Help page. */
export const DEMO_USER_EMAIL = '123@123.com'
export const DEMO_USER_PASSWORD = '123456'
/** Staff demo mobile. The super-admin stays on DEMO_USER_EMAIL and has no phone. */
export const DEMO_STAFF_PHONE = '13800000002'

function demoPhone(national: string): { phoneE164: string; phoneMasked: string } {
  const phoneE164 = normalizeCnMobile(national)
  if (!phoneE164) throw new Error(`invalid demo phone ${national}`)
  return { phoneE164, phoneMasked: maskCnMobile(phoneE164) }
}

/** Deterministic local seed — sole super-admin is DEMO_USER; staff account is non-admin. */
export async function seedDemoTenant(
  db: Db,
  redis: Redis,
): Promise<{ orgId: string; projectId: string; userId: string }> {
  const orgId = 'org_demo'
  const projectId = 'proj_demo'
  const userId = 'user_demo'
  const adminId = 'user_admin'

  const now = new Date()
  const demoHash = await hashPassword(DEMO_USER_PASSWORD)
  const adminHash = await hashPassword('admin1234')

  const [existing] = await db
    .select()
    .from(organizations)
    .where(eq(organizations.id, orgId))
    .limit(1)
  if (existing) {
    // Sole super-admin: DEMO_USER only. Demote any other global admins on boot.
    const staff = demoPhone(DEMO_STAFF_PHONE)
    await db
      .update(users)
      .set({
        email: DEMO_USER_EMAIL,
        passwordHash: demoHash,
        roleGlobal: 'admin',
        phoneE164: null,
        phoneMasked: null,
        phoneBound: false,
        updatedAt: now,
      })
      .where(eq(users.id, userId))
    await db
      .update(users)
      .set({
        roleGlobal: 'user',
        passwordHash: adminHash,
        phoneE164: staff.phoneE164,
        phoneMasked: staff.phoneMasked,
        phoneBound: true,
        updatedAt: now,
      })
      .where(eq(users.id, adminId))

    const [mem] = await db
      .select()
      .from(memberships)
      .where(eq(memberships.id, 'mem_demo'))
      .limit(1)
    if (mem) {
      await db
        .update(memberships)
        .set({
          orgId,
          projectId,
          userId,
          role: 'owner',
          status: 'active',
          updatedAt: now,
        })
        .where(eq(memberships.id, 'mem_demo'))
    } else {
      await db.insert(memberships).values({
        id: 'mem_demo',
        orgId,
        projectId,
        userId,
        role: 'owner',
        status: 'active',
        createdAt: now,
        updatedAt: now,
      })
    }
    await db
      .update(memberships)
      .set({ role: 'member', status: 'active', updatedAt: now })
      .where(eq(memberships.id, 'mem_admin'))

    const [w] = await db
      .select()
      .from(wallets)
      .where(eq(wallets.orgId, orgId))
      .limit(1)
    await syncQuotaBalance(redis, orgId, w?.pointsBalance ?? 12800)
    await seedDemoTemplates(db, redis, { orgId, projectId, userId })
    return { orgId, projectId, userId }
  }

  const planExpires = new Date(now.getTime() + 365 * 86400000)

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

  const staff = demoPhone(DEMO_STAFF_PHONE)
  await db.insert(users).values([
    {
      id: userId,
      email: DEMO_USER_EMAIL,
      passwordHash: demoHash,
      displayName: 'Demo User',
      roleGlobal: 'admin',
      phoneBound: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: adminId,
      email: 'admin@vertexidea.local',
      passwordHash: adminHash,
      displayName: 'Staff',
      roleGlobal: 'user',
      phoneE164: staff.phoneE164,
      phoneMasked: staff.phoneMasked,
      phoneBound: true,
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
      role: 'member',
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
  await seedDemoTemplates(db, redis, { orgId, projectId, userId })
  return { orgId, projectId, userId }
}
